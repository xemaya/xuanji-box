import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { forge, forgeDone } from '../../engine/forge';
import type { Ctx } from '../ctx';
import { canvasTex, type Mats } from '../mats';
import { padMat } from '../repair';
import { buildHuangzhong } from './huangzhong6';
import { QING_LU, STAR, STROKES, TUBE_H, tubeAng } from './logic';
import { envScale, softSpecular } from './tex6';

/**
 * 圆案的上半截：案面上立着十二根铜管，围成一圈，从北边那根最高的起一根比一根矮。
 * 管口里塞着一撮灰，对应的钟一响就喷出来；灰还会在案面上从一根管脚扫到另一根管脚，十一笔连成一颗缺一笔的星。
 * 底下是鼓身（gu6）：案面、铜管、灰线都在 spin 里跟着鼓身转，喷出来的灰不跟着转。
 * 案心不转：一只铜座（xin6），正中那颗铜钮是师父那根铜管的管帽，结局时整根升起来。
 *
 * 本地原点在鼓心正下方的地面。第 0 根在 -Z（背对镜头那一侧）稍偏，往 -X 数；整圈错开半格，正面两根管之间露得出案心。
 */
export const QI_R = 3.6;
export const QI_H = 4.55;
const MOUTH_R = 2.3;
const LID_R = 1.62;
/** 案心留给铜座的孔 */
export const CORE_R = 0.6;
const TUBE_R = 0.2;

/** 第 i 根管在案面上的方位 */
const dirOf = (i: number) => {
  const a = tubeAng(i);
  return new THREE.Vector3(-Math.sin(a), 0, -Math.cos(a));
};

interface Puff {
  at: THREE.Vector3;
  n: number;
  strength: number;
  /** 平着散（扫掉一笔时） */
  flat?: boolean;
}

export interface Qi {
  root: THREE.Group;
  /** 案面高（本地 y） */
  top: number;
  /** 管口（本地） */
  mouths: THREE.Vector3[];
  zones: { tubes: THREE.Mesh[]; table: THREE.Mesh };
  /** 转的那一半：案面、铜管、灰线。鼓身也挂在这里 */
  spin: THREE.Group;
  /** 案身的两种紫檀 */
  wood: { face: THREE.MeshPhysicalMaterial; body: THREE.MeshPhysicalMaterial };
  /** 第 i 根管里的灰冲空了（玉磬那根：灰没了，露出金钉） */
  empty(i: number, on: boolean): void;
  /** 在哪儿冒一把灰、烟（鼓心的本地坐标，不跟着转） */
  emit(at: THREE.Vector3, n: number, strength: number, flat?: boolean): void;
  /** 师父的铜管（结局从案心升起） */
  huangzhong: THREE.Group;
  /** 案面平漆的材质（本关拿去压冷轮廓光的反光，见 tex6 capDirSpecular） */
  lacquer: THREE.MeshStandardMaterial[];
  /** 第 i 根管口喷灰 */
  puff(i: number, strength?: number): void;
  /** 第 i 根管自己亮一下 */
  glint(i: number): void;
  /** 案面上的灰星：第 k 笔（0 … 10）从管脚扫到管脚。已经有的不再画 */
  stroke(k: number, dur?: number): void;
  /** 画了几笔 */
  drawn(): number;
  /** 直接摆好十一笔，或者收掉（读档） */
  setStar(on: boolean): void;
  /** 缺的那一笔：走到一半就散 */
  half(): Promise<void>;
  /** 灰星带着多少光（0 … 1）。1 是刚连成；退远看得见淡淡一颗是 0.3 上下 */
  shine(k: number): void;
  /** 缺的那一笔隔一会儿又往前探一探，还是走到一半就散 */
  probe(on: boolean): void;
  /** 缺的那一笔的两头（本地坐标，贴着案面）：0 是末一根管脚，1 是头一根 */
  gapEnds: readonly [THREE.Vector3, THREE.Vector3];
  /** 手描着的灰光：从第 end 头起，走到了几成；收尾：fall 整段散开落下去，否则悄悄退掉 */
  trace(end: 0 | 1, k: number): void;
  traceOff(fall: boolean): void;
  /** 师父的铜管升起（0 … 1）；铜座抬着它的时候 lift 是抬了多高 */
  setHz(k: number, lift?: number): void;
  /** 铜管那盏暖灯（0 … 1） */
  hzLight(k: number): void;
  update(dt: number): void;
}

function ashTexture(): THREE.Texture {
  const c = forge(128, 128, `void main() {
  vec2 q = uv * 2.0 - 1.0;
  float n = fbm(uv * vec2(4.0), vec2(4.0), 5, 13u), m = fbm(uv * vec2(9.0), vec2(9.0), 4, 29u);
  float r = length(q) + 0.55 * (n - 0.5);
  float a = pow(1.0 - smoothstep(0.0, 0.92, r), 1.6) * (0.55 + 0.9 * m) * (1.0 - smoothstep(0.7, 0.98, length(q)));
  frag = vec4(1.0, 1.0, 1.0, clamp(a, 0.0, 1.0)); }`);
  forgeDone();
  return canvasTex(c ?? document.createElement('canvas'));
}

/** 案面上的浮灰：管脚周围积着一圈，往外散成薄薄一层；中间几道是袖子拂过的 */
function dustCanvas(): HTMLCanvasElement | null {
  return forge(1024, 1024, `void main() {
  vec2 q = (uv * 2.0 - 1.0) * ${QI_R.toFixed(2)};
  float r = length(q), a = atan(q.x, -q.y);
  float k = a / 6.2831853 * 12.0;
  float foot = length(vec2((fract(k + 0.5) - 0.5) * 6.2831853 / 12.0 * ${MOUTH_R.toFixed(2)}, r - ${MOUTH_R.toFixed(2)}));
  float n = fbm(uv * vec2(9.0), vec2(9.0), 6, 7u), g = noise(uv * vec2(420.0), vec2(420.0), 3u), w = fbm(uv * vec2(3.0) + 0.2, vec2(3.0), 4, 51u);
  float heap = 1.0 - smoothstep(0.24, 0.62 + 0.3 * (n - 0.5), foot);
  float film = smoothstep(0.36, 0.7, n) * (1.0 - smoothstep(2.3, 3.35, r)) * smoothstep(1.35, 1.6, r) * (0.35 + 0.65 * smoothstep(0.42, 0.6, w));
  float al = max(heap * (0.35 + 0.5 * n), film * 0.4) * (0.45 + 0.8 * g);
  frag = vec4(vec3(0.62 + 0.3 * g), clamp(al * 0.8, 0.0, 0.55)); }`);
}

/** 案面上一圈勾连卷云：错金细线 */
function scrollCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d')!;
  g.strokeStyle = '#fff';
  g.lineCap = 'round';
  const curl = (s: number) => {
    // 一朵卷云：一道长弧，两头各卷一圈
    g.lineWidth = s * 0.07;
    g.beginPath();
    g.moveTo(-s * 0.5, s * 0.12);
    g.bezierCurveTo(-s * 0.25, -s * 0.42, s * 0.2, s * 0.42, s * 0.5, -s * 0.12);
    g.stroke();
    for (const k of [-1, 1]) {
      g.beginPath();
      for (let t = 0; t <= 1; t += 0.04) {
        const a = Math.PI * (0.5 + 2.3 * t);
        const r = s * 0.2 * (1 - t * 0.8);
        const x = k * (s * 0.24 + Math.cos(a) * r);
        const y = k * (s * 0.1 + Math.sin(a) * r);
        if (t === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    }
  };
  const n = 36;
  const R = 512 * (2.98 / QI_R);
  for (let i = 0; i < n; i++) {
    g.save();
    g.translate(512, 512);
    g.rotate((i / n) * Math.PI * 2);
    g.translate(0, -R);
    curl(74);
    g.restore();
  }
  return c;
}

/** 一笔灰：顺着走向几丝深浅，边上毛、两头收 */
/** 师父那根铜管一共升起多高 */
export const HZ_RISE = 2.5;

/** 缺的那一笔留下的暗痕：一条边上发虚的深色，两头断得参差 */
function scarCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 32;
  const g = c.getContext('2d')!;
  g.filter = 'blur(2.5px)';
  g.fillStyle = 'rgba(255,255,255,0.85)';
  for (let i = 0; i < 64; i++) {
    const h = 15 + 5 * Math.sin(i * 1.7) + 3 * Math.sin(i * 0.61);
    g.fillRect(i * 8 - 1, 16 - h / 2, 10, h);
  }
  return c;
}

function strokeCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 64;
  const g = c.getContext('2d')!;
  let seed = 17;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.filter = 'blur(3px)';
  g.fillStyle = 'rgba(214,204,184,0.5)';
  g.beginPath();
  g.moveTo(0, 32);
  const N = 64;
  const w = (t: number) => 15 * Math.min(1, 0.35 + Math.min(t, 1 - t) * 30) * (0.82 + 0.18 * Math.sin(t * 9 + 1));
  for (let i = 0; i <= N; i++) g.lineTo((i / N) * 1024, 32 - w(i / N) - rnd() * 3);
  for (let i = N; i >= 0; i--) g.lineTo((i / N) * 1024, 32 + w(i / N) + rnd() * 3);
  g.fill();
  g.filter = 'none';
  for (let k = 0; k < 34; k++) {
    const y = 32 + (rnd() - 0.5) * 26;
    const x0 = rnd() * 700;
    g.strokeStyle = rnd() < 0.7 ? `rgba(250,244,232,${0.2 + rnd() * 0.4})` : `rgba(120,110,98,${0.2 + rnd() * 0.3})`;
    g.lineWidth = 0.8 + rnd() * 2;
    g.beginPath();
    g.moveTo(x0, y);
    g.lineTo(Math.min(1016, x0 + 160 + rnd() * 500), y + (rnd() - 0.5) * 5);
    g.stroke();
  }
  // 灰薄的地方露出底下的木头，不是一条匀的光带
  g.globalCompositeOperation = 'destination-out';
  for (let k = 0; k < 900; k++) {
    g.fillStyle = `rgba(0,0,0,${0.15 + rnd() * 0.5})`;
    g.fillRect(rnd() * 1024, 14 + rnd() * 36, 2 + rnd() * 10, 1 + rnd() * 2.4);
  }
  g.globalCompositeOperation = 'source-over';
  // 灰粒溅在边上
  for (let k = 0; k < 320; k++) {
    g.fillStyle = `rgba(236,228,214,${0.2 + rnd() * 0.5})`;
    const y = 32 + (rnd() + rnd() - 1) * 30;
    g.fillRect(12 + rnd() * 1000, y, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  return c;
}

/** 一笔灰底下那层余烬的光：当中一道细而亮的芯，外头一圈宽而淡的晕；两头虚 */
function emberCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d')!;
  const im = g.createImageData(256, 64);
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 256; x++) {
      const d = y - 31.5;
      const v = (0.7 * Math.exp(-((d / 3.4) ** 2)) + 0.3 * Math.exp(-((d / 12) ** 2))) * Math.min(1, Math.min(x, 255 - x) / 14);
      const i = (y * 256 + x) * 4;
      im.data[i] = im.data[i + 1] = im.data[i + 2] = 255 * v;
      im.data[i + 3] = 255;
    }
  g.putImageData(im, 0, 0);
  return c;
}

export function buildQi(ctx: Ctx, mats: Mats): Qi {
  const root = new THREE.Group();
  const spin = new THREE.Group();
  root.add(spin);
  const top = QI_H;
  // 紫檀：深紫褐，清漆。压暗、去饱和一档：玩家机位里它最大、最红、在正中，比编钟还抢（G5 美术第四、五轮，主 session）
  const zitan = mats.wood.clone();
  zitan.color = new THREE.Color(0.27, 0.2, 0.19);
  zitan.clearcoat = 0.38;
  const zitanDark = zitan.clone();
  zitanDark.color = new THREE.Color(0.17, 0.122, 0.116);
  // 案上的细金线：本关自己一份，暗一点、糙一点（G5 关口提了曝光以后，盖边上几个点炸成纯白）
  const gold6 = mats.gold.clone();
  gold6.color = new THREE.Color(0xc89c56);
  gold6.roughness = 0.36;
  softSpecular(gold6, 0.9);

  // 案面：一块圆板
  const shape = new THREE.Shape();
  shape.absarc(0, 0, QI_R, 0, Math.PI * 2, false);
  shape.holes.push(new THREE.Path().absarc(0, 0, CORE_R + 0.03, 0, Math.PI * 2, true));
  const slabGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.05, bevelSegments: 2, curveSegments: 48 });
  slabGeo.rotateX(-Math.PI / 2);
  {
    // UV 按平面坐标铺木纹
    const pos = slabGeo.attributes.position;
    const uv = slabGeo.attributes.uv as THREE.BufferAttribute;
    const nor = slabGeo.attributes.normal;
    for (let i = 0; i < pos.count; i += 3) {
      // 案沿：木纹顺着圆走；一个三角形跨过背面那道缝的，接着往外数
      const side = Math.abs(nor.getY(i)) < 0.75;
      const a0 = Math.atan2(pos.getX(i), pos.getZ(i));
      for (let j = i; j < i + 3; j++) {
        if (!side) {
          uv.setXY(j, pos.getX(j) / 7 + 0.5, pos.getZ(j) / 7 + 0.5);
          continue;
        }
        const a = Math.atan2(pos.getX(j), pos.getZ(j));
        uv.setXY(j, (a0 + Math.atan2(Math.sin(a - a0), Math.cos(a - a0))) * 0.5, pos.getY(j) / 1.9);
        // 圆的，不要一片一片的
        const up = nor.getY(j);
        const flat = Math.sqrt(1 - up * up) / Math.hypot(pos.getX(j), pos.getZ(j)) * (pos.getX(i) * nor.getX(i) + pos.getZ(i) * nor.getZ(i) < 0 ? -1 : 1);
        nor.setXYZ(j, pos.getX(j) * flat, up, pos.getZ(j) * flat);
      }
    }
  }
  const slab = new THREE.Mesh(slabGeo, zitan);
  // 挤出 0.3、上下倒角各 0.04：顶面正好落在 top
  slab.position.y = top - 0.34;
  slab.castShadow = slab.receiveShadow = true;
  spin.add(slab);
  envScale(slab, 0.5);
  // 案沿两圈细金线，夹一圈卷云
  const inlay = (map: THREE.Texture) =>
    new THREE.MeshStandardMaterial({ map, alphaMap: map, color: 0xb98d4a, metalness: 1, roughness: 0.4, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const r of [2.68, 3.28, 3.52]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.016, r + 0.016, 96), gold6);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = top + 0.012;
    spin.add(ring);
  }
  {
    const cloud = new THREE.Mesh(new THREE.PlaneGeometry(QI_R * 2, QI_R * 2), inlay(canvasTex(scrollCanvas())));
    cloud.rotation.x = -Math.PI / 2;
    cloud.position.y = top + 0.01;
    cloud.renderOrder = 2;
    spin.add(cloud);
  }

  // 浮灰一层：贴着案面，在金线上、灰线下
  {
    const c = dustCanvas();
    forgeDone();
    if (c) {
      const film = new THREE.Mesh(
        new THREE.PlaneGeometry(QI_R * 2, QI_R * 2).rotateX(-Math.PI / 2),
        new THREE.MeshStandardMaterial({ map: canvasTex(c), color: 0x7d7062, roughness: 1, metalness: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      );
      film.position.y = top + 0.013;
      film.receiveShadow = true;
      film.renderOrder = 3;
      spin.add(film);
    }
  }

  // ---- 十二根铜管：管身、管口一道圆唇、管脚一道箍，合成一个网格；里壁和灰另两个
  const mouths = TUBE_H.map((h, i) => dirOf(i).multiplyScalar(MOUTH_R).setY(top + h));
  const feet = TUBE_H.map((_, i) => dirOf(i).multiplyScalar(MOUTH_R).setY(top));
  const tubeMat = mats.bronze.clone();
  tubeMat.color = new THREE.Color(0.98, 0.8, 0.56);
  tubeMat.roughness = Math.min(1, mats.bronze.roughness + 0.16);
  softSpecular(tubeMat, 1.1);
  // 葭灰：一小撮灰，中间略鼓、贴管壁的一圈发暗，灰里细细的颗粒
  const ashC = document.createElement('canvas');
  ashC.width = ashC.height = 128;
  {
    const g = ashC.getContext('2d')!;
    const r = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    r.addColorStop(0, '#8a8178');
    r.addColorStop(0.6, '#5e564e');
    r.addColorStop(1, '#1c1814');
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 900; i++) {
      const v = 60 + Math.random() * 90;
      g.fillStyle = `rgba(${v},${v * 0.95},${v * 0.88},0.35)`;
      g.fillRect(Math.random() * 128, Math.random() * 128, 1.5, 1.5);
    }
  }
  const ashMat = new THREE.MeshStandardMaterial({ map: canvasTex(ashC), color: 0xb0a69c, roughness: 1 });
  {
    const outer: THREE.BufferGeometry[] = [];
    const inner: THREE.BufferGeometry[] = [];
    const ashes: THREE.BufferGeometry[] = [];
    TUBE_H.forEach((h, i) => {
      const f = feet[i];
      const to7 = i === QING_LU;
      const put = (g: THREE.BufferGeometry, y: number, to: THREE.BufferGeometry[]) => to.push(g.translate(f.x, top + y, f.z));
      const ring = (r: number, t: number) => new THREE.TorusGeometry(r, t, 8, 28).rotateX(Math.PI / 2);
      put(new THREE.CylinderGeometry(TUBE_R, TUBE_R, h, 28, 1, true), h / 2, outer);
      put(ring(TUBE_R, 0.036), h, outer);
      put(ring(TUBE_R + 0.01, 0.022), h - 0.14, outer);
      put(new THREE.CylinderGeometry(TUBE_R + 0.03, TUBE_R + 0.08, 0.1, 28, 1, false), 0.05, outer);
      put(new THREE.CylinderGeometry(TUBE_R - 0.03, TUBE_R - 0.03, 0.12, 20, 1, true), h - 0.06, inner);
      if (!to7) put(new THREE.CircleGeometry(TUBE_R - 0.03, 20).rotateX(-Math.PI / 2), h - 0.045, ashes);
    });
    const t = new THREE.Mesh(mergeGeometries(outer), tubeMat);
    t.castShadow = t.receiveShadow = true;
    const dark = mats.bronzeDark.clone();
    dark.side = THREE.BackSide;
    spin.add(t, new THREE.Mesh(mergeGeometries(inner), dark), new THREE.Mesh(mergeGeometries(ashes), ashMat));
  }
  // 玉磬那根管的灰单放：冲空以后沉下去，只剩管底一点
  const ash7 = new THREE.Mesh(new THREE.CircleGeometry(TUBE_R - 0.03, 20).rotateX(-Math.PI / 2), ashMat);
  spin.add(ash7);
  const empty = (i: number, on: boolean) => {
    if (i === QING_LU) ash7.position.copy(feet[i]).setY(top + TUBE_H[i] - (on ? 0.115 : 0.045));
  };
  empty(QING_LU, false);

  // ---- 案心的铜盖：和案面齐平；中间一颗铜钮，其实是师父那根铜管的管帽
  const lidMat = softSpecular(mats.bronze.clone(), 0.7);
  lidMat.color = new THREE.Color(0.8, 0.67, 0.49);
  lidMat.roughness = Math.min(1, mats.bronze.roughness + 0.08);
  {
    const disc = new THREE.Mesh(new THREE.RingGeometry(CORE_R + 0.02, LID_R, 72, 1), lidMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = top + 0.012;
    disc.receiveShadow = true;
    spin.add(disc);
    for (const [r, w] of [
      [LID_R, 0.03],
      [CORE_R + 0.045, 0.028],
    ]) {
      const rim = new THREE.Mesh(new THREE.RingGeometry(r - w, r + w, 72), gold6);
      rim.rotation.x = -Math.PI / 2;
      rim.position.y = top + 0.016;
      spin.add(rim);
    }
    // 铜座升起来以后，看得见井壁，底下是黑的
    const pit = new THREE.Mesh(new THREE.CircleGeometry(CORE_R, 32), new THREE.MeshBasicMaterial({ color: 0x050302 }));
    pit.rotation.x = -Math.PI / 2;
    pit.position.y = top - 0.9;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(CORE_R + 0.02, CORE_R + 0.02, 0.9, 40, 1, true), new THREE.MeshStandardMaterial({ color: 0x2a1d12, roughness: 0.8, metalness: 0.4, side: THREE.BackSide }));
    shaft.position.y = top - 0.45;
    root.add(pit, shaft);
  }
  const huangzhong = new THREE.Group();
  const hzModel = buildHuangzhong(mats);
  {
    hzModel.scale.setScalar(1.25);
    hzModel.visible = false;
    huangzhong.add(hzModel);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.225, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), lidMat);
    cap.scale.y = 0.75;
    cap.position.y = 2.62;
    cap.castShadow = true;
    huangzhong.add(cap);
    root.add(huangzhong);
  }
  const setHz = (k: number, lift = 0) => {
    huangzhong.position.y = top - 2.6 + HZ_RISE * k + lift;
    hzModel.visible = k > 0;
  };
  setHz(0);

  // ---- 点区
  const tubeZones = TUBE_H.map((h, i) => {
    const z = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, h + 0.25, 12), padMat());
    z.position.copy(feet[i]).setY(top + h / 2 + 0.1);
    spin.add(z);
    return z;
  });
  const tableZone = new THREE.Mesh(new THREE.CylinderGeometry(QI_R + 0.1, QI_R + 0.1, 0.3, 32), padMat());
  tableZone.position.y = top - 0.16;
  spin.add(tableZone);

  // ---- 灰飞粒子：一个池子
  const N = 2600;
  const geo = new THREE.BufferGeometry();
  const P = new Float32Array(N * 3);
  const A = new Float32Array(N);
  const S = new Float32Array(N);
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geo.setAttribute('alpha', new THREE.BufferAttribute(A, 1));
  geo.setAttribute('size', new THREE.BufferAttribute(S, 1));
  const ptsMat = new THREE.ShaderMaterial({
    uniforms: { map: { value: ashTexture() }, color: { value: new THREE.Color(1.0, 0.88, 0.7) }, uScale: { value: 1200 } },
    vertexShader: `uniform float uScale; attribute float alpha; attribute float size; varying float vA; varying vec2 vR;
      void main(){ vA = alpha; float r = float(gl_VertexID) * 2.399 + alpha * 0.8; vR = vec2(cos(r), sin(r)); vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * uScale / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 color; varying float vA; varying vec2 vR;
      void main(){ vec2 q = gl_PointCoord - 0.5; float a = texture2D(map, vec2(q.x * vR.x - q.y * vR.y, q.x * vR.y + q.y * vR.x) + 0.5).a * vA; if (a < 0.003) discard; gl_FragColor = vec4(color * a, a); }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(geo, ptsMat);
  pts.frustumCulled = false;
  pts.renderOrder = 9;
  root.add(pts);
  const vel = new Float32Array(N * 3);
  const life = new Float32Array(N);
  const maxLife = new Float32Array(N);
  /** 每粒的最亮程度：软烟 0.3；灰粒（斜阳里一闪一闪的亮点）0.9 */
  const amax = new Float32Array(N);
  /** 0 软烟，1 灰粒，2 落回来的灰（抛出去、落到案面上、歇一会儿） */
  const kind = new Uint8Array(N);
  let next = 0;
  // 管口一亮：铜口里一圈暖光（加色），加一盏跟着最近一次灰飞走的小暖灯，把管口周围的紫檀照亮一下。
  // 灰飞是这一关的主反馈（G3 关口条件 3）：远看、静帧里都要一眼看出是哪一管
  const glowMat = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,236,200,1)');
    r.addColorStop(0.35, 'rgba(255,200,130,0.6)');
    r.addColorStop(1, 'rgba(255,170,90,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
    return canvasTex(c);
  })();
  const mouthGlow = mouths.map((m) => {
    // 朝着镜头的一团：总览里从侧面看过来，也认得出是哪一根管口
    const d = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMat, color: 0xffc888, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    d.scale.setScalar(1.25);
    d.position.copy(m).setY(m.y + 0.08);
    d.visible = false;
    d.renderOrder = 8;
    spin.add(d);
    return d;
  });
  const glowT = new Array(12).fill(-1);
  const puffLamp = new THREE.PointLight(0xffc27a, 0, 3.4, 2);
  root.add(puffLamp);
  let lampT = -1;
  /** 跟着鼓身转的点 → 不转的坐标（灰喷出来以后不跟着转） */
  const Y = new THREE.Vector3(0, 1, 0);
  const out = (v: THREE.Vector3) => v.applyAxisAngle(Y, spin.rotation.y);
  let turned = 0;
  const emit = (p: Puff) => {
    for (let k = 0; k < p.n; k++) {
      const i = next;
      next = (next + 1) % N;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * 0.16;
      P[i * 3] = p.at.x + Math.cos(a) * r;
      P[i * 3 + 1] = p.at.y + 0.02;
      P[i * 3 + 2] = p.at.z + Math.sin(a) * r;
      const out = p.flat ? 0.5 : 0.05;
      vel[i * 3] = Math.cos(a) * (out + Math.random() * 0.12);
      vel[i * 3 + 1] = (p.flat ? 0.2 + Math.random() * 0.4 : 1.4 + Math.random() * 1.6) * p.strength;
      vel[i * 3 + 2] = Math.sin(a) * (out + Math.random() * 0.12);
      life[i] = 0;
      maxLife[i] = (p.flat ? 1.6 : 2.2) + Math.random() * 1.6;
      S[i] = (p.flat ? 0.05 : 0.14) + Math.random() * 0.14;
      A[i] = 0;
      kind[i] = 0;
      amax[i] = p.flat ? 0.3 : 0.55;
      // 前四成是灰粒：细、亮、升得快，聚成一根细柱
      if (!p.flat && k < p.n * 0.4) {
        P[i * 3] = p.at.x + Math.cos(a) * r * 0.5;
        P[i * 3 + 2] = p.at.z + Math.sin(a) * r * 0.5;
        vel[i * 3] *= 0.5;
        vel[i * 3 + 2] *= 0.5;
        vel[i * 3 + 1] = (3.2 + Math.random() * 3.8) * p.strength;
        maxLife[i] = 1.6 + Math.random() * 1.6;
        S[i] = 0.06 + Math.random() * 0.055;
        amax[i] = 1;
        kind[i] = 1;
      } else if (!p.flat && k < p.n * 0.62) {
        // 抛出去的灰：一小把，画一道弧落回案面
        const v = 0.35 + Math.random() * 0.75;
        vel[i * 3] = Math.cos(a) * v;
        vel[i * 3 + 2] = Math.sin(a) * v;
        vel[i * 3 + 1] = (1.1 + Math.random() * 1.5) * p.strength;
        maxLife[i] = 3.2 + Math.random() * 2.2;
        S[i] = 0.035 + Math.random() * 0.04;
        amax[i] = 0.62;
        kind[i] = 2;
      } else if (!p.flat && p.strength > 0.5) {
        // 软烟：不是一口气全喷出来（那样抱成一团棉花），先猛后缓吐大半秒，管口到顶上连成一缕，越往上越散、越淡
        const late = Math.random() ** 1.4;
        P[i * 3] = p.at.x + Math.cos(a) * r * 0.55;
        P[i * 3 + 2] = p.at.z + Math.sin(a) * r * 0.55;
        life[i] = -0.85 * late;
        vel[i * 3 + 1] = (5.2 - 3.4 * late) * (0.6 + Math.random() * 0.55) * p.strength;
        maxLife[i] = 2.4 + Math.random() * 1.9;
        S[i] = 0.12 + Math.random() * 0.12;
        amax[i] = 0.62 - 0.16 * late;
      }
    }
  };

  // ---- 一根管自己亮一下：罩在管外的一层加色光
  const shell = new THREE.CylinderGeometry(TUBE_R + 0.05, TUBE_R + 0.05, 1, 24, 1, true).translate(0, 0.5, 0);
  const glints = [0, 1, 2].map(() => {
    const m = new THREE.Mesh(shell, new THREE.MeshBasicMaterial({ color: 0xffb860, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.visible = false;
    m.renderOrder = 7;
    spin.add(m);
    return { m, t: -1 };
  });
  let glintNext = 0;
  const glint = (i: number) => {
    const g = glints[glintNext++ % glints.length];
    g.t = 0;
    g.m.position.copy(feet[i]);
    g.m.scale.y = TUBE_H[i];
    g.m.visible = true;
  };
  let clock = 0;

  // ---- 案面上的灰线
  const strokeMat = new THREE.MeshStandardMaterial({ map: canvasTex(strokeCanvas()), color: new THREE.Color(0.74, 0.67, 0.55), transparent: true, depthWrite: false, roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  // 十一笔、缺的那一笔、它两头留下的断茬：灰、余烬各一件合着画，一笔一格
  const strokeGeo = new THREE.PlaneGeometry(1, 0.2).rotateX(-Math.PI / 2).translate(0.5, 0, 0);
  const emberGeo = new THREE.PlaneGeometry(1, 0.72).rotateX(-Math.PI / 2).translate(0.5, 0.004, 0);
  const emberMat = new THREE.MeshBasicMaterial({ map: canvasTex(emberCanvas()), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 });
  const ASH = 16;
  const GAP = 11;
  const ashes12 = new THREE.InstancedMesh(strokeGeo, strokeMat, ASH);
  const embers12 = new THREE.InstancedMesh(emberGeo, emberMat, ASH);
  ashes12.renderOrder = 3;
  embers12.renderOrder = 4;
  for (const m of [ashes12, embers12]) {
    m.frustumCulled = m.visible = false;
    spin.add(m);
  }
  const EMBER = new THREE.Color(1.0, 0.58, 0.2);
  interface Line {
    m: THREE.Matrix4;
    A: THREE.Vector3;
    B: THREE.Vector3;
    len: number;
    /** 走了多长（0 … 1） */
    k: number;
    t: number;
    dur: number;
    /** 走到几成就停（缺的那一笔 0.5） */
    frac: number;
    /** 亮着多少、刚画完那一下另加多少 */
    lit: number;
    hot: number;
    /** 散掉的时候变细（1 … 0） */
    thin: number;
    on: boolean;
    done: (() => void) | null;
  }
  const lines: Line[] = [...STROKES, [STAR[11], STAR[0]] as const].map(([a, b]) => {
    const dir = feet[b].clone().sub(feet[a]).normalize();
    const A = feet[a].clone().addScaledVector(dir, 0.3).setY(top + 0.026);
    const B = feet[b].clone().addScaledVector(dir, -0.3).setY(top + 0.026);
    const m = new THREE.Matrix4().makeRotationY(Math.atan2(-dir.z, dir.x)).setPosition(A);
    return { m, A, B, len: A.distanceTo(B), k: 0, t: 0, dur: 0, frac: 1, lit: 0, hot: 0, thin: 1, on: false, done: null };
  });
  // 缺的那一笔：两头各留一截断茬，中间一道没有光的暗痕
  for (const [from, to, part] of [[lines[GAP].A, lines[GAP].B, 0.2], [lines[GAP].B, lines[GAP].A, 0.11]] as const) {
    const dir = to.clone().sub(from).normalize();
    const B = from.clone().lerp(to, part);
    lines.push({ ...lines[GAP], m: new THREE.Matrix4().makeRotationY(Math.atan2(-dir.z, dir.x)).setPosition(from), A: from, B, len: from.distanceTo(B) });
  }
  // 手描的那一笔：从两头各备一条
  const TRACE = lines.length;
  for (const [from, to] of [[lines[GAP].A, lines[GAP].B], [lines[GAP].B, lines[GAP].A]]) {
    const dir = to.clone().sub(from).normalize();
    lines.push({ ...lines[GAP], m: new THREE.Matrix4().makeRotationY(Math.atan2(-dir.z, dir.x)).setPosition(from), A: from, B: to });
  }
  let tracing = false;
  const scarMat = new THREE.MeshBasicMaterial({ map: canvasTex(scarCanvas()), color: 0x0d0805, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const scar = new THREE.Mesh(strokeGeo, scarMat);
  scar.applyMatrix4(lines[GAP].m);
  scar.scale.set(lines[GAP].len, 1, 1.9);
  scar.renderOrder = 3;
  scar.visible = false;
  spin.add(scar);
  /** 断茬和暗痕：半笔散了以后才有 */
  const cut = (on: boolean) => {
    for (const l of lines.slice(GAP + 1, TRACE)) Object.assign(l, { on, k: 1, t: 0, dur: 0, hot: 0, thin: 1, lit: 0, done: null });
    scar.visible = on;
  };
  let shine = 0;
  let probing = false;
  let probeT = 0;
  const M4 = new THREE.Matrix4();
  const tint = new THREE.Color();
  /** 从第 k 笔起画：frac 走到几成，lit 画的时候多亮 */
  const begin = (l: Line, dur: number, frac: number, hot: number, done: (() => void) | null = null) => Object.assign(l, { on: true, t: 0, k: 0, dur, frac, hot, lit: 0, thin: 1, done });
  const scatter = (l: Line, n: number) => {
    const reach = l.k * l.len;
    const c = Math.max(1, Math.ceil(reach / 0.16));
    for (let i = 0; i <= c; i++) emit({ at: out(l.A.clone().lerp(l.B, ((i / c) * reach) / l.len)), n, strength: 1, flat: true });
    l.thin = 0.999;
  };
  /** 画着的、亮着的，每帧摆一遍 */
  const layStar = (dt: number) => {
    const g = lines[GAP];
    if (probing && !g.on && !tracing) {
      probeT += dt;
      if (probeT > 3.4) {
        probeT = 0;
        begin(g, 1.3, 0.5, 0.35, () => scatter(g, 3));
      }
    }
    let any = false;
    let sum = 0;
    lines.forEach((l, i) => {
      if (l.on) {
        if (l.t < l.dur) {
          l.t = Math.min(l.dur, l.t + dt);
          const q = l.t / l.dur;
          l.k = l.frac * (1 - (1 - q) * (1 - q));
          // 笔头上一直扬着灰：这道线是灰扫出来的
          emit({ at: out(l.A.clone().lerp(l.B, l.k)), n: 2, strength: 0.1 });
          if (l.t >= l.dur) {
            const f = l.done;
            l.done = null;
            f?.();
          }
        }
        if (l.thin < 1) {
          l.thin = Math.max(0, l.thin - dt * 2);
          if (!l.thin) l.on = false;
        } else if (l.hot > 0 && l.t >= l.dur) l.hot = Math.max(0, l.hot - dt * 0.9);
        const to = i === GAP ? l.hot : shine * (0.92 + 0.08 * Math.sin(clock * 1.7 + i * 1.9)) + l.hot * 0.9;
        l.lit += (to * l.thin - l.lit) * Math.min(1, dt * 10);
        if (i < GAP) sum += l.k * Math.min(1, l.lit);
        any = true;
      }
      const w = l.on ? 1 : 0;
      M4.copy(l.m).scale(tmpV.set(Math.max(1e-4, l.k * l.len * w), 1, Math.max(1e-4, l.thin * w)));
      ashes12.setMatrixAt(i, M4);
      embers12.setMatrixAt(i, M4);
      embers12.setColorAt(i, tint.copy(EMBER).multiplyScalar(l.on ? l.lit * (i > GAP && i < TRACE ? 1.5 : 1.15) : 0));
    });
    ashes12.visible = embers12.visible = any;
    if (scar.visible) scarMat.opacity += (0.8 * Math.min(1, shine + 0.3) - scarMat.opacity) * Math.min(1, dt * 2 || 1);
    if (any) {
      ashes12.instanceMatrix.needsUpdate = embers12.instanceMatrix.needsUpdate = true;
      embers12.instanceColor!.needsUpdate = true;
    }
    return sum / 11;
  };
  const tmpV = new THREE.Vector3();

  // 师父那根铜管一道光柱：从高处落在管上，和第一关结局的光柱同一种画法（几层加色锥，中间亮、边上虚、越往上越淡）
  const hzShaft = (() => {
    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 128;
    const g = c.getContext('2d')!;
    const gr = g.createLinearGradient(0, 128, 0, 0);
    gr.addColorStop(0, 'rgb(40,40,40)');
    gr.addColorStop(0.08, 'rgb(170,170,170)');
    gr.addColorStop(0.4, 'rgb(90,90,90)');
    gr.addColorStop(1, 'rgb(0,0,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 4, 128);
    const mat = new THREE.ShaderMaterial({
      uniforms: { alphaMap: { value: new THREE.CanvasTexture(c) }, color: { value: new THREE.Color(1.0, 0.8, 0.5) }, opacity: { value: 0 } },
      vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D alphaMap; uniform vec3 color; uniform float opacity; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        void main(){ float f = abs(dot(normalize(vN), normalize(vV))); float a = texture2D(alphaMap, vUv).r * opacity * f * f;
          gl_FragColor = vec4(color * a, a); }`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const m = new THREE.Group();
    for (const k of [1, 0.6]) {
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(1.5 * k, 0.5 * k, 9, 20, 1, true), mat);
      cone.position.y = top + 4.3;
      cone.renderOrder = 6;
      m.add(cone);
    }
    m.visible = false;
    root.add(m);
    return { m, mat };
  })();
  // 一束窄的暖光，从镜头那一侧、比管中段略低照过来：竖着的铜管像一面柱镜，镜头在上方，灯得在下方对称的位置，高光才反进镜头
  // （放在上方时整根发暗）。用聚光不用点光：点光贴着案面，案沿亮出一团光斑
  const hzLamp = new THREE.SpotLight(0xffc68a, 0, 8, 0.28, 0.6, 2);
  hzLamp.position.set(0, top + 0.8, 4.6);
  hzLamp.target.position.set(0, top + 1.3, 0);
  root.add(hzLamp, hzLamp.target);

  return {
    root,
    top,
    mouths,
    zones: { tubes: tubeZones, table: tableZone },
    spin,
    wood: { face: zitan, body: zitanDark },
    empty,
    emit: (at, n, strength, flat) => emit({ at, n, strength, flat }),
    huangzhong,
    lacquer: [zitan, zitanDark],
    puff(i, strength = 1) {
      const at = out(mouths[i].clone());
      emit({ at, n: Math.round(420 * strength), strength: Math.max(0.35, strength) });
      glowT[i] = 0;
      mouthGlow[i].visible = true;
      if (strength > 0.25) glint(i);
      puffLamp.position.copy(at).setY(at.y + 0.35);
      lampT = 0;
    },
    glint,
    stroke(k, dur = 0.55) {
      if (!lines[k].on) begin(lines[k], dur, 1, 1);
    },
    drawn: () => lines.filter((l, i) => i < GAP && l.on).length,
    setStar(on) {
      tracing = false;
      for (const l of lines) Object.assign(l, { on: on && lines.indexOf(l) < GAP, k: 1, t: 0, dur: 0, hot: 0, thin: 1, lit: on ? shine : 0, done: null });
      cut(on);
      scarMat.opacity = 0;
      probeT = 0;
      layStar(0);
    },
    half() {
      return new Promise<void>((done) => {
        const l = lines[GAP];
        begin(l, 1.5, 0.5, 1, () => {
          scatter(l, 9);
          cut(true);
          scarMat.opacity = 0;
          done();
        });
      });
    },
    shine(k) {
      shine = k;
    },
    probe(on) {
      probing = on;
      probeT = 0;
    },
    gapEnds: [lines[GAP].A, lines[GAP].B],
    trace(end, k) {
      const l = lines[TRACE + end];
      if (!tracing) {
        // 自己探着的那半笔让给手
        const g = lines[GAP];
        if (g.on) Object.assign(g, { t: g.dur, done: null, thin: Math.min(g.thin, 0.999) });
        Object.assign(l, { on: true, k: 0, t: 0, dur: 0, hot: 1, lit: 0.6, thin: 1, done: null });
        tracing = true;
      }
      // 光头走过的地方扬起一点灰
      if (k > l.k + 1e-4) emit({ at: out(l.A.clone().lerp(l.B, k)), n: 2, strength: 0.12 });
      l.k = k;
      l.hot = 1.25;
    },
    traceOff(fall) {
      if (!tracing) return;
      tracing = false;
      probeT = 0;
      for (const l of lines.slice(TRACE)) {
        if (!l.on || l.thin < 1) continue;
        if (fall) scatter(l, 26);
        else l.thin = 0.999;
      }
    },
    setHz,
    hzLight(k) {
      hzLamp.intensity = 85 * k;
      hzShaft.mat.uniforms.opacity.value = 0.22 * k;
      hzShaft.m.visible = k > 0.001;
    },
    update(dt) {
      clock += dt;
      // 落在案面上的灰跟着案面转
      const by = spin.rotation.y - turned;
      turned = spin.rotation.y;
      const [cb, sb] = [Math.cos(by), Math.sin(by)];
      // 点的像素大小跟着视口高、镜头视角走（窗口缩放、竖屏都对）
      const cam = ctx.stage.camera as THREE.PerspectiveCamera;
      ptsMat.uniforms.uScale.value = (ctx.stage.sceneHeight / 2) / Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
      for (let i = 0; i < N; i++) {
        if (maxLife[i] <= 0) continue;
        life[i] += dt;
        if (life[i] < 0) {
          A[i] = 0;
          continue;
        }
        const k = life[i] / maxLife[i];
        if (k >= 1) {
          maxLife[i] = 0;
          A[i] = 0;
          continue;
        }
        if (kind[i] === 2) {
          // 落回来的灰：到了案面就停住，出了案沿接着往下掉
          const onTable = P[i * 3] ** 2 + P[i * 3 + 2] ** 2 < (QI_R - 0.05) ** 2;
          vel[i * 3 + 1] -= 3.4 * dt;
          for (let q = 0; q < 3; q++) P[i * 3 + q] += vel[i * 3 + q] * dt;
          if (onTable && P[i * 3 + 1] < top + 0.03) {
            P[i * 3 + 1] = top + 0.03;
            vel[i * 3] = vel[i * 3 + 1] = vel[i * 3 + 2] = 0;
            if (by) [P[i * 3], P[i * 3 + 2]] = [P[i * 3] * cb + P[i * 3 + 2] * sb, P[i * 3 + 2] * cb - P[i * 3] * sb];
          }
          A[i] = Math.min(1, k * 12) * Math.min(1, (1 - k) * 2.2) * amax[i] * (vel[i * 3 + 1] === 0 ? 0.5 : 1);
          continue;
        }
        // 烟柱不是直的：越往上越绕，两股气互相拧着走
        const sway = Math.min(1, life[i] * 1.6) * (kind[i] ? 0.8 : 1.5) * dt;
        vel[i * 3] += Math.sin(P[i * 3 + 1] * 2.3 + P[i * 3 + 2] * 1.7 + clock * 1.4) * sway;
        vel[i * 3 + 2] += Math.cos(P[i * 3 + 1] * 1.9 - P[i * 3] * 1.5 - clock * 1.1) * sway;
        P[i * 3] += vel[i * 3] * dt;
        P[i * 3 + 1] += vel[i * 3 + 1] * dt;
        P[i * 3 + 2] += vel[i * 3 + 2] * dt;
        vel[i * 3 + 1] *= 1 - dt * 0.9;
        vel[i * 3] += (Math.random() - 0.5) * dt * 0.2;
        vel[i * 3 + 2] += (Math.random() - 0.5) * dt * 0.2;
        S[i] += dt * (kind[i] ? 0.02 : 0.5);
        // 灰粒一闪一闪（斜阳里翻转的灰片）
        const tw = kind[i] === 1 ? 0.65 + 0.35 * Math.sin(life[i] * 23 + i) : 1;
        A[i] = Math.min(1, k * 8) * (1 - k) * (1 - k) * amax[i] * tw;
      }
      const star = layStar(dt);
      for (const g of glints) {
        if (g.t < 0) continue;
        g.t += dt;
        const k = g.t / 3.2;
        // 亮住一会儿再淡：眼睛从钟上移过来还看得见
        (g.m.material as THREE.MeshBasicMaterial).opacity = k >= 1 ? 0 : 0.42 * Math.min(1, k * 12) * Math.min(1, (1 - k) * 1.8);
        if (k >= 1) {
          g.t = -1;
          g.m.visible = false;
        }
      }
      for (let i = 0; i < 12; i++) {
        if (glowT[i] < 0) continue;
        glowT[i] += dt;
        const k = glowT[i] / 3.2;
        mouthGlow[i].material.opacity = k >= 1 ? 0 : 0.8 * Math.min(1, k * 14) * (1 - k);
        if (k >= 1) {
          glowT[i] = -1;
          mouthGlow[i].visible = false;
        }
      }
      if (lampT >= 0) {
        lampT += dt;
        const k = lampT / 1.6;
        puffLamp.intensity = k >= 1 ? 0 : Math.min(1, k * 10) * (1 - k) * (1 - k) * 8;
        if (k >= 1) lampT = -1;
      } else {
        // 灰星自己照亮管脚和案心
        puffLamp.position.set(0, top + 0.9, 0);
        puffLamp.intensity = 3.2 * star;
      }
      geo.attributes.position.needsUpdate = true;
      (geo.attributes.alpha as THREE.BufferAttribute).needsUpdate = true;
      (geo.attributes.size as THREE.BufferAttribute).needsUpdate = true;
    },
  };
}
