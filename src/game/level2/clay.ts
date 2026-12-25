import * as THREE from 'three';

/**
 * 现塑现铸：扫出来的网、距离场取的面，都收进同一份顶点里，合成一两张网。
 * 每个顶点记下这一处凹还是凸，换成颜色——凹处发黑发绿，凸处磨亮，少量鎏金。龙和铜环都用它。
 */

export type P3 = readonly [number, number, number];
export type Field = (x: number, y: number, z: number) => number;

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const step = (a: number, b: number, v: number) => {
  const k = clamp01((v - a) / (b - a));
  return k * k * (3 - 2 * k);
};
/** 两团揉在一起，k 是揉开的宽度 */
export const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
export const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
export const add = (a: P3, b: P3, k = 1): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: P3): P3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** 两头粗细不同的一段 */
export function cone(x: number, y: number, z: number, a: P3, b: P3, ra: number, rb: number): number {
  const bx = b[0] - a[0];
  const by = b[1] - a[1];
  const bz = b[2] - a[2];
  const px = x - a[0];
  const py = y - a[1];
  const pz = z - a[2];
  const h = clamp01((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz));
  const dx = px - bx * h;
  const dy = py - by * h;
  const dz = pz - bz * h;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - (ra + (rb - ra) * h);
}
/** 一批「两头粗细不同的段」，各带一只包围球：离得够远、揉不进来的直接跳过。k 是揉开的宽度（0 就是硬接） */
export class Rods {
  private m: number[] = [];
  private list: [P3, P3, number, number, number][] = [];
  add(a: P3, b: P3, ra: number, rb: number, k: number): this {
    const half = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 2;
    this.m.push((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, half + Math.max(ra, rb) + k);
    this.list.push([a, b, ra, rb, k]);
    return this;
  }
  join(x: number, y: number, z: number, d: number): number {
    const m = this.m;
    for (let i = 0; i < this.list.length; i++) {
      const dx = x - m[i * 4];
      const dy = y - m[i * 4 + 1];
      const dz = z - m[i * 4 + 2];
      const reach = d + m[i * 4 + 3];
      if (reach < 0 || dx * dx + dy * dy + dz * dz > reach * reach) continue;
      const q = this.list[i];
      const v = cone(x, y, z, q[0], q[1], q[2], q[3]);
      d = q[4] > 0 ? smin(d, v, q[4]) : Math.min(d, v);
    }
    return d;
  }
}
export const ball = (x: number, y: number, z: number, c: P3, r: number) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r;
export const egg = (x: number, y: number, z: number, c: P3, r: P3) => {
  const k = Math.hypot((x - c[0]) / r[0], (y - c[1]) / r[1], (z - c[2]) / r[2]);
  return (k - 1) * Math.min(r[0], r[1], r[2]);
};
/** 锈斑用的软噪声，-1..1 */
export const blotch = (x: number, y: number, z: number) =>
  (Math.sin(x * 7.1 + Math.sin(z * 5.3) * 1.7) * Math.sin(y * 6.3 + Math.sin(x * 4.1) * 1.9) + Math.sin(z * 9.7 + y * 3.1) * 0.6) / 1.6;

/** 凹处黑里透绿 → 平处旧铜 → 凸处磨亮；gild 是鎏金的分量 */
export function tone(o: number, gild = 0): [number, number, number] {
  const mid = step(0.05, 0.7, o);
  const hi = step(0.74, 1, o);
  const c: [number, number, number] = [mix(mix(0.05, 0.47, mid), 1.12, hi), mix(mix(0.1, 0.475, mid), 1.0, hi), mix(mix(0.082, 0.4, mid), 0.76, hi)];
  if (gild > 0) {
    const k = gild * step(0.1, 0.7, o);
    return [mix(c[0], 2.3, k), mix(c[1], 1.68, k), mix(c[2], 0.84, k)];
  }
  return c;
}

// ---------- 收集顶点 ----------

export const SKIN = 0;
export const CAST = 1;
/** 一张图盖多大一块（和共用的铜一致） */
const PERIOD = 1.7;

export class Clay {
  p: number[] = [];
  n: number[] = [];
  t: number[] = [];
  c: number[] = [];
  idx: [number[], number[]] = [[], []];
  /** 这一段塑的是哪一块（dragon2.ts：身子、头、四肢），每个点都记着，张嘴、低头时要分得开 */
  part = 0;
  tag: number[] = [];

  /** 把另一份料并进来 */
  join(o: Clay): this {
    const n = this.p.length / 3;
    const far = <T>(a: T[], b: T[]) => {
      for (const v of b) a.push(v);
    };
    far(this.p, o.p);
    far(this.n, o.n);
    far(this.t, o.t);
    far(this.c, o.c);
    far(this.tag, o.tag);
    for (const k of [0, 1] as const) for (const i of o.idx[k]) this.idx[k].push(i + n);
    return this;
  }

  /** open：0 藏在缝里，1 露在外头；gild：鎏金的分量 */
  vert(p: P3, n: P3, open: number, uv?: readonly [number, number], gild = 0): number {
    this.p.push(p[0], p[1], p[2]);
    this.n.push(n[0], n[1], n[2]);
    // 没给 UV 的留空，合成的时候按每个三角面的朝向投影
    this.t.push(uv ? uv[0] : NaN, uv ? uv[1] : NaN);
    this.c.push(...tone(clamp01(open + 0.16 * blotch(p[0], p[1], p[2]) * (1 - open * 0.5)), gild));
    this.tag.push(this.part);
    return this.p.length / 3 - 1;
  }

  tri(a: number, b: number, c: number, kind: number): void {
    this.idx[kind].push(a, b, c);
  }

  /** 一张规整的网：rows × cols 个点，法线从网自己算 */
  net(
    at: (i: number, j: number) => P3,
    rows: number,
    cols: number,
    o: { closed?: boolean; open(i: number, j: number): number; uv?(i: number, j: number): [number, number]; gild?(i: number, j: number): number; kind?(i: number, j: number): number },
  ): void {
    const P: P3[] = [];
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) P.push(at(i, j));
    const get = (i: number, j: number) => P[Math.min(rows - 1, Math.max(0, i)) * cols + (o.closed ? (j + cols) % cols : Math.min(cols - 1, Math.max(0, j)))];
    const base: number[] = [];
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < cols; j++) {
        let n = unit(cross(sub(get(i, j + 1), get(i, j - 1)), sub(get(i + 1, j), get(i - 1, j))));
        // 收成一点的两极：四邻叠在一起，叉不出法线，就朝着离开下一圈的方向
        if (n[0] === 0 && n[1] === 0 && n[2] === 0) {
          const k = i ? i - 1 : i + 1;
          n = unit(sub(P[i * cols + j], add([0, 0, 0], add(get(k, 0), get(k, cols >> 1)), 0.5)));
        }
        base.push(this.vert(P[i * cols + j], n, o.open(i, j), o.uv?.(i, j), o.gild?.(i, j) ?? 0));
      }
    const jn = o.closed ? cols : cols - 1;
    for (let i = 0; i < rows - 1; i++)
      for (let j = 0; j < jn; j++) {
        const a = base[i * cols + j];
        const b = base[i * cols + ((j + 1) % cols)];
        const c = base[(i + 1) * cols + j];
        const d = base[(i + 1) * cols + ((j + 1) % cols)];
        const k = o.kind?.(i, j) ?? CAST;
        this.tri(a, b, c, k);
        this.tri(b, d, c, k);
      }
  }

  /** 距离场取面。keep：这一点要不要留；kind：这一点归哪种料 */
  carve(f: Field, lo: P3, hi: P3, h: number, o: { keep?(x: number, y: number, z: number): boolean; kind?(x: number, y: number, z: number): number; gild?(x: number, y: number, z: number): number; uv?(x: number, y: number, z: number): [number, number]; reach?: number; dull?: number } = {}): void {
    const nx = Math.ceil((hi[0] - lo[0]) / h) + 1;
    const ny = Math.ceil((hi[1] - lo[1]) / h) + 1;
    const nz = Math.ceil((hi[2] - lo[2]) / h) + 1;
    const val = new Float32Array(nx * ny * nz);
    // 先按大块看一眼，离面远的整块跳过
    const B = 5;
    const far = B * h * 0.5 * 1.7321 * 1.25;
    for (let bz = 0; bz < nz; bz += B)
      for (let by = 0; by < ny; by += B)
        for (let bx = 0; bx < nx; bx += B) {
          const m = f(lo[0] + (bx + B / 2 - 0.5) * h, lo[1] + (by + B / 2 - 0.5) * h, lo[2] + (bz + B / 2 - 0.5) * h);
          const skip = Math.abs(m) > far;
          for (let z = bz; z < Math.min(nz, bz + B); z++)
            for (let y = by; y < Math.min(ny, by + B); y++)
              for (let x = bx; x < Math.min(nx, bx + B); x++) val[x + nx * (y + ny * z)] = skip ? m : f(lo[0] + x * h, lo[1] + y * h, lo[2] + z * h);
        }
    const id = new Int32Array(nx * ny * nz).fill(-1);
    const reach = o.reach ?? 0.05;
    const kept: boolean[] = [];
    const kinds: number[] = [];
    const first = this.p.length / 3;
    const e = h * 0.7;
    for (let z = 0; z < nz - 1; z++)
      for (let y = 0; y < ny - 1; y++)
        for (let x = 0; x < nx - 1; x++) {
          const at = x + nx * (y + ny * z);
          let neg = 0;
          for (let c = 0; c < 8; c++) if (val[at + (c & 1) + ((c >> 1) & 1) * nx + (c >> 2) * nx * ny] < 0) neg++;
          if (neg === 0 || neg === 8) continue;
          let sx = 0;
          let sy = 0;
          let sz = 0;
          let k = 0;
          for (let c = 0; c < 8; c++)
            for (let ax = 0; ax < 3; ax++) {
              if ((c >> ax) & 1) continue;
              const d = c | (1 << ax);
              const va = val[at + (c & 1) + ((c >> 1) & 1) * nx + (c >> 2) * nx * ny];
              const vb = val[at + (d & 1) + ((d >> 1) & 1) * nx + (d >> 2) * nx * ny];
              if (va < 0 === vb < 0) continue;
              const u = va / (va - vb);
              sx += (c & 1) + (ax === 0 ? u : 0);
              sy += ((c >> 1) & 1) + (ax === 1 ? u : 0);
              sz += (c >> 2) + (ax === 2 ? u : 0);
              k++;
            }
          const px = lo[0] + (x + sx / k) * h;
          const py = lo[1] + (y + sy / k) * h;
          const pz = lo[2] + (z + sz / k) * h;
          const f1 = f(px + e, py - e, pz - e);
          const f2 = f(px - e, py - e, pz + e);
          const f3 = f(px - e, py + e, pz - e);
          const f4 = f(px + e, py + e, pz + e);
          const n = unit([f1 - f2 - f3 + f4, -f1 - f2 + f3 + f4, -f1 + f2 - f3 + f4]);
          // 四点的平均比面上高多少：凸棱为正，缝里为负
          const bend = (f1 + f2 + f3 + f4) / (4 * e);
          const a1 = f(px + n[0] * reach, py + n[1] * reach, pz + n[2] * reach) / reach;
          const open = clamp01(Math.min(a1, 1) * 0.8 + 0.02 + (bend > 0 ? 1.1 : 2.2) * bend) * (o.dull ?? 1);
          const kd = o.kind?.(px, py, pz) ?? CAST;
          id[at] = this.vert([px, py, pz], n, open, kd === SKIN ? o.uv?.(px, py, pz) : undefined, o.gild?.(px, py, pz) ?? 0);
          kept.push(o.keep?.(px, py, pz) ?? true);
          kinds.push(kd);
        }
    const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
      if (a < 0 || b < 0 || c < 0 || d < 0) return;
      if (!(kept[a - first] || kept[b - first] || kept[c - first] || kept[d - first])) return;
      const same = kinds[a - first] + kinds[b - first] + kinds[c - first] + kinds[d - first] === SKIN * 4;
      const us = same ? [this.t[a * 2], this.t[b * 2], this.t[c * 2], this.t[d * 2]] : [0];
      const k = same && Math.max(...us) - Math.min(...us) < 0.4 ? SKIN : CAST;
      if (flip) {
        this.tri(a, c, b, k);
        this.tri(b, c, d, k);
      } else {
        this.tri(a, b, c, k);
        this.tri(b, d, c, k);
      }
    };
    const X = 1;
    const Y = nx;
    const Z = nx * ny;
    for (let z = 1; z < nz - 1; z++)
      for (let y = 1; y < ny - 1; y++)
        for (let x = 1; x < nx - 1; x++) {
          const at = x + nx * (y + ny * z);
          const s = val[at] < 0;
          if (s !== val[at + X] < 0) quad(id[at - Y - Z], id[at - Z], id[at - Y], id[at], !s);
          if (s !== val[at + Y] < 0) quad(id[at - X - Z], id[at - X], id[at - Z], id[at], !s);
          if (s !== val[at + Z] < 0) quad(id[at - X - Y], id[at - Y], id[at - X], id[at], !s);
        }
  }

  /** 两种料各成一张网；mirror：左右翻过来的那一条；bend：每个点跟着弯多少（张嘴、低头），照没翻之前的位置算 */
  geometry(kind: number, mirror: boolean, bend?: (x: number, y: number, z: number, part: number) => [number, number]): THREE.BufferGeometry {
    const src = this.idx[kind];
    // 同一个点朝三个方向投影各算一个，接缝处才不会把贴图拉成一道道折线
    const map = new Int32Array(this.p.length).fill(-1);
    const pos: number[] = [];
    const nor: number[] = [];
    const uv: number[] = [];
    const col: number[] = [];
    const ben: number[] = [];
    const idx = new Array<number>(src.length);
    const s = mirror ? -1 : 1;
    const { p, n, t, c } = this;
    for (let k = 0; k < src.length; k += 3) {
      const A = src[k] * 3;
      const B = src[k + 1] * 3;
      const D = src[k + 2] * 3;
      const nx = Math.abs(n[A] + n[B] + n[D]);
      const ny = Math.abs(n[A + 1] + n[B + 1] + n[D + 1]);
      const nz = Math.abs(n[A + 2] + n[B + 2] + n[D + 2]);
      const side = nx > ny && nx > nz ? 0 : ny > nz ? 1 : 2;
      for (let q = 0; q < 3; q++) {
        const v = src[k + (mirror ? (3 - q) % 3 : q)];
        const own = kind === SKIN || t[v * 2] === t[v * 2];
        const key = v * 3 + (own ? 0 : side);
        if (map[key] < 0) {
          map[key] = pos.length / 3;
          pos.push(p[v * 3], p[v * 3 + 1], p[v * 3 + 2] * s);
          nor.push(n[v * 3], n[v * 3 + 1], n[v * 3 + 2] * s);
          if (own) uv.push(t[v * 2], t[v * 2 + 1]);
          else uv.push((side === 0 ? p[v * 3 + 2] : p[v * 3]) / PERIOD, (side === 1 ? p[v * 3 + 2] : p[v * 3 + 1]) / PERIOD);
          col.push(c[v * 3], c[v * 3 + 1], c[v * 3 + 2]);
          if (bend) ben.push(...bend(p[v * 3], p[v * 3 + 1], p[v * 3 + 2], this.tag[v]));
        }
        idx[k + q] = map[key];
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    if (bend) g.setAttribute('aBend', new THREE.Float32BufferAttribute(ben, 2));
    g.setIndex(idx);
    return g;
  }
}

/** 顶点色也管光泽：缝里的锈是哑的、不像金属，磨亮的地方更亮 */
export function patina(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  m.vertexColors = true;
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      // 多重采样时，三角形边上的像素取的是面外头的点，顶点色会顺着坡度推到零以下，算出来的光就是负的：
      // 远看是沿着棱的一串黑点。推到一以上也不行：金属的反光里有一项 1 / (1 - 颜色)，会翻成很大的负数。两头都截住
      .replace('#include <color_fragment>', 'diffuseColor.rgb = clamp(diffuseColor.rgb * max(vColor.rgb, vec3(0.0)), 0.0, 1.0);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * mix(1.55, 0.7, clamp(vColor.g, 0.0, 1.0)), 0.2, 1.0);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= mix(0.25, 1.0, smoothstep(0.1, 0.45, vColor.g));');
  };
  m.customProgramCacheKey = () => 'patina';
  return m;
}
