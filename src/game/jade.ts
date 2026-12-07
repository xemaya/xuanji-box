import * as THREE from 'three';

/**
 * 玉璧的程序化贴图：青玉的絮状沁色 + 谷纹（每粒乳丁外绕一道带尾的阴刻涡线）+ 内外两道弦纹。
 * 乳丁本身是真几何（见 items.ts），这里只画它周围的阴刻和沁色，位置由 JADE_NUBS 两边共用。
 */
export const JADE_RO = 0.4;
export const JADE_RI = 0.12;
/** 贴图覆盖 [-SPAN/2, SPAN/2]，璧面按位置取 UV，两半玉珏拼起来纹路是连续的 */
export const JADE_SPAN = 0.84;
export const NUB_R = 0.0135;

export interface Nub {
  x: number;
  y: number;
  a: number;
}

export const JADE_NUBS: Nub[] = (() => {
  const out: Nub[] = [];
  const radii = [0.177, 0.2125, 0.248, 0.2835, 0.319, 0.3545];
  radii.forEach((r, j) => {
    const n = Math.round((2 * Math.PI * r) / 0.0415);
    for (let i = 0; i < n; i++) {
      const a = ((i + (j % 2) * 0.5) / n) * Math.PI * 2;
      out.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, a });
    }
  });
  return out;
})();

function hash(x: number, y: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function vnoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash(xi, yi);
  const b = hash(xi + 1, yi);
  const c = hash(xi, yi + 1);
  const d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, y: number, oct = 4): number {
  let s = 0;
  let amp = 0.5;
  let norm = 0;
  for (let o = 0; o < oct; o++) {
    s += vnoise(x, y) * amp;
    norm += amp;
    x = x * 2.03 + 17.1;
    y = y * 2.03 + 9.7;
    amp *= 0.5;
  }
  return s / norm;
}

const sstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export interface JadeTex {
  map: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
}

let cache: JadeTex | null = null;

export function jadeTextures(N = 1024): JadeTex {
  if (cache) return cache;
  const k = N / JADE_SPAN;
  const P = (v: number) => (v / JADE_SPAN + 0.5) * N;

  // ---- 高度图：先用 2D 画笔画出弦纹与涡线 ----
  const hc = document.createElement('canvas');
  hc.width = hc.height = N;
  const g = hc.getContext('2d')!;
  g.fillStyle = '#808080';
  g.fillRect(0, 0, N, N);
  const ring = (r: number, w: number, col: string) => {
    g.strokeStyle = col;
    g.lineWidth = w * k;
    g.beginPath();
    g.arc(N / 2, N / 2, r * k, 0, Math.PI * 2);
    g.stroke();
  };
  ring(0.388, 0.03, '#bcbcbc'); // 外缘起一道宽棱
  ring(0.3705, 0.006, '#383838');
  ring(0.134, 0.032, '#bcbcbc'); // 好（孔）缘
  ring(0.1535, 0.006, '#383838');
  g.strokeStyle = '#3c3c3c';
  g.lineCap = 'round';
  g.lineWidth = 0.0036 * k;
  for (const n of JADE_NUBS) {
    const cx = P(n.x);
    const cy = P(-n.y); // 画布 y 向下
    const t0 = -n.a + Math.PI * 0.2;
    const rr = (NUB_R + 0.0034) * k;
    g.beginPath();
    g.arc(cx, cy, rr, t0, t0 + Math.PI * 1.55);
    // 涡尾：顺势甩出去一小段
    const te = t0 + Math.PI * 1.55;
    const ex = cx + Math.cos(te) * rr;
    const ey = cy + Math.sin(te) * rr;
    g.quadraticCurveTo(ex + Math.cos(te + 1.2) * rr * 0.7, ey + Math.sin(te + 1.2) * rr * 0.7, ex + Math.cos(te + 0.55) * rr * 1.05, ey + Math.sin(te + 0.55) * rr * 1.05);
    g.stroke();
  }
  const hd = g.getImageData(0, 0, N, N).data;
  const h = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) h[i] = hd[i * 4] / 255;
  // 3×3 盒式模糊，抹掉画笔的硬边
  const hb = new Float32Array(N * N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      let s = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = Math.min(N - 1, Math.max(0, x + dx));
          const yy = Math.min(N - 1, Math.max(0, y + dy));
          s += h[yy * N + xx];
        }
      hb[y * N + x] = s / 9;
    }

  // ---- 颜色 + 法线，逐像素 ----
  const cc = document.createElement('canvas');
  cc.width = cc.height = N;
  const cg = cc.getContext('2d')!;
  const cimg = cg.createImageData(N, N);
  const nc = document.createElement('canvas');
  nc.width = nc.height = N;
  const ng = nc.getContext('2d')!;
  const nimg = ng.createImageData(N, N);
  const deep = [18, 100, 58];
  const mid = [52, 152, 96];
  const pale = [124, 204, 154];
  const vein = [194, 236, 208];
  const rust = [150, 104, 58];
  const flat = [96, 184, 134];
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const ux = (x / N - 0.5) * JADE_SPAN;
      const uy = (0.5 - y / N) * JADE_SPAN;
      const r = Math.hypot(ux, uy);
      const inside = r > JADE_RI - 0.014 && r < JADE_RO + 0.014;
      let cr: number;
      let cgr: number;
      let cb: number;
      let hh = 0.5;
      if (!inside) {
        [cr, cgr, cb] = flat;
      } else {
        const px = x / N;
        const py = y / N;
        const n1 = fbm(px * 5.2 + 3.1, py * 5.2 + 8.4);
        const n2 = fbm(px * 13 + 40.2, py * 13 + 2.7);
        const rv = 1 - Math.abs(2 * fbm(px * 7.5 + 11.3, py * 7.5 + 5.9, 5) - 1);
        const a = sstep(0.3, 0.68, n1);
        const b = Math.pow(n2, 2.2) * 0.6;
        const v = Math.pow(rv, 7) * 0.5;
        cr = deep[0] + (mid[0] - deep[0]) * a;
        cgr = deep[1] + (mid[1] - deep[1]) * a;
        cb = deep[2] + (mid[2] - deep[2]) * a;
        cr += (pale[0] - cr) * b;
        cgr += (pale[1] - cgr) * b;
        cb += (pale[2] - cb) * b;
        cr += (vein[0] - cr) * v;
        cgr += (vein[1] - cgr) * v;
        cb += (vein[2] - cb) * v;
        // 一角的赭色沁
        let da = Math.atan2(uy, ux) - 3.7;
        da = Math.atan2(Math.sin(da), Math.cos(da));
        const m = sstep(0.5, 0.72, fbm(px * 4 + 71, py * 4 + 13)) * Math.exp(-(da * da) / 0.55) * sstep(0.2, 0.36, r) * 0.62;
        cr += (rust[0] - cr) * m;
        cgr += (rust[1] - cgr) * m;
        cb += (rust[2] - cb) * m;
        hh = hb[i] + (vnoise(x * 0.37, y * 0.37) - 0.5) * 0.02;
        // 阴刻处积色发暗，起棱处略亮
        const ao = 0.6 + 0.4 * sstep(0.22, 0.5, hb[i]) + 0.12 * sstep(0.52, 0.72, hb[i]);
        cr *= ao;
        cgr *= ao;
        cb *= ao;
      }
      cimg.data[i * 4] = Math.min(255, cr);
      cimg.data[i * 4 + 1] = Math.min(255, cgr);
      cimg.data[i * 4 + 2] = Math.min(255, cb);
      cimg.data[i * 4 + 3] = 255;
      h[i] = hh;
    }
  cg.putImageData(cimg, 0, 0);
  const S = 3.2;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const xl = h[y * N + Math.max(0, x - 1)];
      const xr = h[y * N + Math.min(N - 1, x + 1)];
      const yu = h[Math.max(0, y - 1) * N + x];
      const yd = h[Math.min(N - 1, y + 1) * N + x];
      let nx = -(xr - xl) * S;
      let ny = (yd - yu) * S;
      const l = Math.hypot(nx, ny, 1);
      nx /= l;
      ny /= l;
      nimg.data[i * 4] = (nx * 0.5 + 0.5) * 255;
      nimg.data[i * 4 + 1] = (ny * 0.5 + 0.5) * 255;
      nimg.data[i * 4 + 2] = (1 / l) * 0.5 * 255 + 127.5;
      nimg.data[i * 4 + 3] = 255;
    }
  ng.putImageData(nimg, 0, 0);

  const map = new THREE.CanvasTexture(cc);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const normal = new THREE.CanvasTexture(nc);
  normal.anisotropy = 8;
  cache = { map, normal };
  return cache;
}

/**
 * 玉衡（窥管）的贴图：碧玉，比玉璧深一些；两端各三道弦纹，中段是一节节的竹节纹。
 * 画布横向绕管一周（首尾相接），纵向沿着管长。
 */
export function tubeJadeTextures(): { map: THREE.CanvasTexture; normal: THREE.CanvasTexture } {
  const W = 256;
  const H = 1024;
  const height = new Float32Array(W * H);
  const groove = (v: number, at: number, w: number) => Math.exp(-(((v - at) / w) ** 2));
  for (let y = 0; y < H; y++) {
    const v = y / H;
    let g = 0;
    for (const e of [0.085, 0.1, 0.115]) g += groove(v, e, 0.0032) + groove(v, 1 - e, 0.0032);
    // 竹节：七节，节上一道浅棱
    for (let k = 1; k < 7; k++) g -= groove(v, 0.14 + (k * 0.72) / 7, 0.006) * 0.45;
    for (let x = 0; x < W; x++) height[y * W + x] = -g;
  }
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    return c;
  };
  const cm = mk();
  const gm = cm.getContext('2d')!;
  const im = gm.createImageData(W, H);
  const cn = mk();
  const gn = cn.getContext('2d')!;
  const inn = gn.createImageData(W, H);
  const deep = [10, 62, 40];
  const mid = [30, 108, 72];
  const pale = [92, 168, 124];
  const vein = [176, 226, 196];
  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const a = (x / W) * Math.PI * 2;
      // 绕一周首尾相接：横坐标换成圆上的点
      const px = Math.cos(a) * 1.4;
      const py = Math.sin(a) * 1.4;
      const n1 = fbm(px + v * 9.0 + 31, py + v * 2.0 + 7, 5);
      const n2 = fbm(px * 2.4 + v * 22 + 3, py * 2.4 - v * 5 + 51, 4);
      const t = sstep(0.3, 0.72, n1);
      const col = [0, 0, 0];
      for (let k = 0; k < 3; k++) col[k] = deep[k] + (mid[k] - deep[k]) * t + (pale[k] - mid[k]) * sstep(0.55, 0.85, n1) * 0.9;
      // 絮：细而淡的白筋
      const w = sstep(0.045, 0.0, Math.abs(n2 - 0.5)) * sstep(0.35, 0.7, n1) * 0.55;
      for (let k = 0; k < 3; k++) col[k] += (vein[k] - col[k]) * w;
      const hh = height[y * W + x];
      const ao = 1 + hh * 0.42;
      const i = (y * W + x) * 4;
      im.data[i] = col[0] * ao;
      im.data[i + 1] = col[1] * ao;
      im.data[i + 2] = col[2] * ao;
      im.data[i + 3] = 255;
      const hy = (height[Math.min(H - 1, y + 1) * W + x] - height[Math.max(0, y - 1) * W + x]) * 2.2;
      const nl = Math.hypot(hy, 1);
      inn.data[i] = 128;
      inn.data[i + 1] = 128 + (-hy / nl) * 127;
      inn.data[i + 2] = 128 + (1 / nl) * 127;
      inn.data[i + 3] = 255;
    }
  }
  gm.putImageData(im, 0, 0);
  gn.putImageData(inn, 0, 0);
  const map = new THREE.CanvasTexture(cm);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.anisotropy = 8;
  const normal = new THREE.CanvasTexture(cn);
  normal.wrapS = THREE.RepeatWrapping;
  return { map, normal };
}
