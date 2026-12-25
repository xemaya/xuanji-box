import * as THREE from 'three';
import type { Rig, ViewDef } from '../../engine/rig';
import { canvasTex } from '../mats';
import { Pile } from './craft5';
import { BAND, flowerCanvas } from './flower5';
import type { Gai } from './gai5';
import type { Lac } from './lac5';
import { SHADOW } from './paint5';
import { BEAM, D, LAST, LID, onLid, R, RACK, RING, SEAT, TILT, W } from './size5';
import type { Station5 } from './station5';

/**
 * 影子：日光从镜子折回去，把镜背那只鸟投在它碰到的东西上。
 * 照真的投：光路上有什么面，就在那一面前头贴一张薄片，片上每一点顺着光倒推回镜子，算出落在画的哪一处。
 * 所以光往下移的时候，房梁、竹帘、盖沿、盖里是连着过去的，跨在两样东西上就两边各有一半。
 * 离得远又大又糊，进了盖里的圆盘就收清楚。
 */
export interface Ying {
  /** 奁后头的横梁和竹帘：看光的时候才露出来 */
  back: THREE.Group;
  /** 镜子在哪、光往哪边走（世界）；k 多亮，veil 让一让（字条露出来的时候） */
  cast(from: THREE.Vector3, dir: THREE.Vector3, k: number, veil: number): void;
  off(): void;
  /** 鸟歪着多少（弧度，看着是顺时针） */
  spin(a: number): void;
  /** 爪子踩稳了，枝上亮一下 */
  settle(k: number): void;
  /** 镜子从 from 往 dir 折光，影子的正中落在哪儿：盖里那一面上、后头梁和帘那一面上，各占几成（past：0 全在盖里，1 全在后头） */
  spot(from: THREE.Vector3, dir: THREE.Vector3): { lid: THREE.Vector3; far: THREE.Vector3; past: number };
  /** 镜架压到 a 时，镜头站在哪儿：光在高处就退远了仰着看，进了圆盘就凑近 */
  frame(v: ViewDef, rig: Rig, a: number, spinY: number): void;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const up = V(0, 1, 0);

export function setupYing(o: { root: THREE.Group; world: THREE.Group; gai: Gai; lac: Lac; st: Station5 }): Ying {
  const { root, world, gai, lac, st } = o;
  // =====================================================================
  //  奁后头的横梁，梁上挂着卷起一半的竹帘。只在看光的时候才在画面里
  // =====================================================================
  const back = new THREE.Group();
  back.visible = false;
  world.add(back);
  {
    const p = new Pile();
    const L = 44;
    const { y0, y1, low } = BEAM;
    p.block(lac.wood, [L, y1 - y0, 1.0], [0, (y0 + y1) / 2, -0.55], { c: 0.09 });
    for (const y of [y0 + 0.26, y1 - 0.3]) p.block(lac.wood, [L, 0.07, 0.05], [0, y, -0.04], { c: 0.018 });
    // 竹帘：一根根细篾，四道编绳，底下一卷
    const w = 11;
    const n = Math.floor((y0 - low - 0.5) / 0.115);
    for (let i = 0; i < n; i++) p.rod(lac.wood, 0.045, w, [0, y0 - 0.08 - i * 0.115, -0.3 + 0.006 * Math.sin(i * 1.7)], 'x', 6);
    p.rod(lac.wood, 0.3, w + 0.1, [0, low + 0.26, -0.3], 'x', 22);
    for (let i = 0; i < 9; i++) p.rod(lac.wood, 0.03, w + 0.1, [0, low + 0.26 + 0.3 * Math.sin((i / 9) * 6.283), -0.3 + 0.3 * Math.cos((i / 9) * 6.283)], 'x', 6);
    for (const x of [-4.6, -1.6, 1.6, 4.6]) {
      p.block(lac.bronze, [0.09, y0 - low, 0.03], [x, (y0 + low) / 2, -0.235], { c: 0.008 });
      p.hoop(lac.bronze, 0.335, 0.03, [x, low + 0.26, -0.3], 'x', 26, 6);
    }
    p.build(back);
    back.traverse((m) => { m.castShadow = false; });
  }

  // =====================================================================
  //  投影
  // =====================================================================
  const tex = canvasTex(flowerCanvas('日', false));
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  const uni = {
    map: { value: tex },
    from: { value: V(0, 0, 0) },
    dir: { value: V(0, 1, 0) },
    inv: { value: new THREE.Matrix3() },
    k: { value: 0 },
    veil: { value: 1 },
    rot: { value: 0 },
    glow: { value: 0 },
    /** 盖里正中离镜子多远；盖子那一面的一点和法线；盖沿有多高（挡光） */
    near: { value: 3 },
    lidP: { value: V(0, 0, 0) },
    lidN: { value: V(0, 0, 1) },
    lidU: { value: V(0, 1, 0) },
    lidX: { value: V(1, 0, 0) },
    lidTop: { value: 9 },
  };
  const make = (far: boolean) =>
    new THREE.ShaderMaterial({
      uniforms: uni,
      defines: far ? { FAR: 1 } : {},
      vertexShader: 'varying vec3 vP; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `uniform sampler2D map; uniform vec3 from, dir, lidP, lidN, lidU, lidX; uniform mat3 inv; uniform float k, veil, rot, glow, near, lidTop; varying vec3 vP;
        void main(){
          vec3 q = inv * (vP - from);          // (走了多远, 横, 竖)
          if (q.x < 0.2) discard;
          #ifdef FAR
            vec3 s = vP - dir * q.x;            // 这一缕光从镜子的哪儿出来
            float t = dot(lidP - s, lidN) / dot(dir, lidN);
            vec3 l = s + dir * t - lidP;
            float shade = 1.0 - smoothstep(lidTop + 0.02, lidTop - 0.02, dot(l, lidU)) * step(abs(dot(l, lidX)), ${(W / 2).toFixed(2)});
          #else
            float shade = 1.0;
          #endif
          float more = max(0.0, q.x - near - 0.25);
          float r = ${SHADOW.toFixed(3)} * (1.0 + 0.16 * more);
          vec2 p = vec2(q.y, q.z) / r;
          float c = cos(rot), n = sin(rot);
          p = vec2(c * p.x - n * p.y, n * p.x + c * p.y) * ${(BAND / 2).toFixed(3)};
          float d = length(p) * 2.0;
          if (d > 1.0) discard;
          float lod = min(3.7, 1.6 * more) + 0.35;
          float a = textureLod(map, p + 0.5, lod).a * 0.4;
          float h = exp2(lod) / 1024.0;
          a += (textureLod(map, p + 0.5 + vec2(h, 0.0), lod).a + textureLod(map, p + 0.5 - vec2(h, 0.0), lod).a + textureLod(map, p + 0.5 + vec2(0.0, h), lod).a + textureLod(map, p + 0.5 - vec2(0.0, h), lod).a) * 0.15;
          a = max(0.0, a - 0.18) / 0.82;       // 画里垫着的那层底光去掉，枝子才压不淡
          // 一团底光，影子才认得出是一整块
          float disc = smoothstep(${BAND.toFixed(2)} * 1.2, ${BAND.toFixed(2)} * 0.9, d);
          vec3 col = vec3(1.0, 0.66, 0.26) * a * (1.0 + 0.9 * glow) + vec3(1.0, 0.7, 0.36) * disc * mix(0.075, 0.035, smoothstep(0.6, 0.0, more));
          float dim = 1.0 / (1.0 + 0.10 * more);
          gl_FragColor = vec4(col * k * veil * shade * dim, 1.0);
        }`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    });
  const lidMat = make(false);
  const farMat = make(true);
  const films: THREE.Mesh[] = [];
  const film = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D) => {
    const f = new THREE.Mesh(g, m);
    f.renderOrder = 9;
    f.visible = false;
    f.frustumCulled = false;
    parent.add(f);
    films.push(f);
  };
  // 盖里：平板（当中空着）、圆盘、玉圈、上头那面壁、盖沿的唇。盖自己的坐标，y 是深，开着的时候朝前
  const RZ = RING.z - D / 2;
  {
    const flat = (g: THREE.BufferGeometry, y: number, z = RZ) => g.rotateX(Math.PI / 2).translate(0, y, z);
    const s = new THREE.Shape();
    const [hw, z0, z1] = [W / 2 - 0.13, -D / 2 + 0.13 - RZ, D / 2 - 0.13 - RZ];
    s.moveTo(-hw, z0).lineTo(hw, z0).lineTo(hw, z1).lineTo(-hw, z1).closePath();
    s.holes.push(new THREE.Path().absarc(0, 0, RING.r1, 0, Math.PI * 2, true) as THREE.Path);
    film(flat(new THREE.ShapeGeometry(s, 64), LID.deep - 0.01), lidMat, gai.pool);
    film(flat(new THREE.CircleGeometry(RING.r0, 64), LID.deep - 0.02), lidMat, gai.pool);
    film(flat(new THREE.RingGeometry(RING.r0, RING.r1, 72), LID.deep - 0.05), lidMat, gai.pool);
    film(new THREE.PlaneGeometry(W - R * 2, LID.deep).rotateY(Math.PI).translate(0, LID.deep / 2, D / 2 - 0.13), lidMat, gai.pool);
    film(new THREE.PlaneGeometry(W - R * 2, 0.13).rotateX(Math.PI / 2).translate(0, -0.012, D / 2 - 0.06), lidMat, gai.pool);
  }
  // 后头：梁的正面和底面、竹帘
  film(new THREE.PlaneGeometry(16, BEAM.y1 - BEAM.y0).translate(0, (BEAM.y0 + BEAM.y1) / 2, -0.005), farMat, back);
  film(new THREE.PlaneGeometry(16, 1).rotateX(Math.PI / 2).translate(0, BEAM.y0 - 0.01, -0.55), farMat, back);
  film(new THREE.PlaneGeometry(11, BEAM.y0 - BEAM.low - 0.5).translate(0, (BEAM.y0 + BEAM.low + 0.5) / 2, -0.2), farMat, back);
  film(new THREE.PlaneGeometry(11, 0.6).translate(0, BEAM.low + 0.26, 0.02), farMat, back);

  const m4 = new THREE.Matrix4();
  const ex = V(0, 0, 0);
  const ey = V(0, 0, 0);
  const lidAt = V(0, 0, 0);
  const nrm = V(0, 0, 0);
  const tmp = V(0, 0, 0);
  const hitAt = V(0, 0, 0);
  const zf = V(0, 0, 1);
  const lid2 = (p: [number, number]) => root.localToWorld(V(0, p[1], p[0]));
  let on = false;

  const show = (v: boolean) => {
    if (v === on) return;
    on = v;
    for (const f of films) f.visible = v;
  };
  /** 影子有多大（半径，照在盖里的时候） */
  const wide = SHADOW * 1.17;
  /** 盖里那一面眼下在哪儿、朝哪边 */
  const square = () => {
    root.updateWorldMatrix(true, false);
    lidAt.copy(lid2(onLid(LID.deep, RING.z)));
    ey.copy(lid2(onLid(LID.deep, RING.z + 1))).sub(lidAt).normalize();
    ex.set(1, 0, 0).transformDirection(root.matrixWorld);
    nrm.crossVectors(ex, ey).normalize();
  };
  /** 光走到盖里那一面、后头那一面各要多远；在盖里离圆心多高；过了盖沿几成 */
  const meet = (from: THREE.Vector3, dir: THREE.Vector3) => {
    // 盖沿那道唇顺着光投到盖里那一面上有多高：低过它的光都让盖子接住了
    tmp.copy(lid2(onLid(0, D)));
    const t = tmp.sub(lidAt).dot(nrm) / dir.dot(nrm);
    const top = tmp.copy(lid2(onLid(0, D))).addScaledVector(dir, -t).sub(lidAt).dot(ey);
    const reach = tmp.copy(lidAt).sub(from).dot(nrm) / dir.dot(nrm);
    const high = tmp.copy(from).addScaledVector(dir, reach).sub(lidAt).dot(ey);
    const past = THREE.MathUtils.smoothstep(high, top - wide, top + wide);
    back.updateWorldMatrix(true, false);
    zf.set(0, 0, 1).transformDirection(back.matrixWorld);
    const tf = tmp.setFromMatrixPosition(back.matrixWorld).sub(from).dot(zf) / dir.dot(zf);
    return { top, reach, high, past, tf };
  };
  const cast: Ying['cast'] = (from, dir, k, veil) => {
    if (k < 0.004) return off();
    show(true);
    square();
    uni.from.value.copy(from);
    uni.dir.value.copy(dir);
    uni.inv.value.setFromMatrix4(m4.makeBasis(dir, ex, ey)).invert();
    uni.lidP.value.copy(lidAt);
    uni.lidN.value.copy(nrm);
    uni.lidU.value.copy(ey);
    uni.lidX.value.copy(ex);
    const { top, reach, high, past, tf } = meet(from, dir);
    uni.lidTop.value = top;
    uni.near.value = near();
    uni.k.value = k;
    uni.veil.value = 0.09 + 0.91 * veil;

    // 光柱：落在盖里几成，照到后头几成
    // 盖里：先碰着的是平板，还是上头那面壁
    const wall = D - 0.13 - RING.z;
    let tn = reach;
    if (high > wall) {
      tmp.copy(lid2(onLid(LID.deep, D - 0.13))).sub(from);
      tn = Math.min(reach, tmp.dot(ey) / dir.dot(ey));
    }
    const list: Parameters<Station5['beam']>[0] = [];
    const end = (t1: number, share: number, open: number) => {
      if (share < 0.02) return;
      const more = Math.max(0, t1 - uni.near.value - 0.25);
      list.push({ a: from.clone(), b: from.clone().addScaledVector(dir, t1), ra: 0.52, rb: wide * (1 + 0.16 * more) * open, k: 0.55 * k * share * veil });
    };
    const inDisc = 1 - THREE.MathUtils.smoothstep(Math.abs(high), 0.05, 0.9);
    end(tn, (1 - past) * (0.34 - 0.14 * inDisc), 0.95);
    end(Math.max(0.5, tf), past * 0.5, 0.95);
    st.beam(list);
    // 落脚处附近照亮一片
    const main = past > 0.5 ? tf : tn;
    hitAt.copy(from).addScaledVector(dir, main - 1.5).addScaledVector(nrm, 0.5);
    st.glow.position.copy(hitAt);
    st.glow.intensity = k * veil * (past > 0.5 ? 10 : 3.2);
    gai.shine(k * inDisc);
  };
  /** 光正好落在圆盘当中时，镜子离它多远：比这近的都看得清 */
  let nearAt = 0;
  const near = () => {
    if (nearAt) return nearAt;
    const [z, y] = onLid(LID.deep, RING.z);
    return (nearAt = Math.hypot(z - (RACK.z - RACK.lens * Math.cos(LAST)), y - (RACK.y + RACK.lens * Math.sin(LAST))));
  };
  const off = () => {
    show(false);
    st.beam(null);
    st.glow.intensity = 0;
    gai.shine(0);
  };

  // =====================================================================
  //  镜头
  // =====================================================================
  const at = V(0, 0, 0);
  const cam = V(0, 0, 0);
  const lerp = THREE.MathUtils.lerp;
  const frame: Ying['frame'] = (v, rig, a, spinY) => {
    // 0：光在圆盘里，凑近；1：光在房梁上，退远了仰着看
    const k = THREE.MathUtils.smoothstep(a, 0.12, 0.25);
    const tall = window.innerWidth / window.innerHeight < 0.85;
    const [z, y] = tall ? [lerp(8.6, 13.5, k), lerp(5.6, 4.3, k)] : [lerp(5.7, 14.3, k), lerp(5.5, 4, k)];
    cam.set(0.5, y, z);
    at.set(0, lerp(tall ? 3.1 : 3.2, tall ? 5.8 : 5.4, k), lerp(-1.4, -3, k));
    const d = cam.sub(at);
    v.target.copy(root.localToWorld(at));
    v.dist = d.length();
    v.pitch = Math.asin(d.y / v.dist);
    v.yaw = spinY + Math.atan2(d.x, d.z);
    v.distMin = v.dist * 0.7;
    v.distMax = v.dist * 1.25;
    if (rig.current === v) rig.recenter();
  };
  const place = () => {
    root.updateWorldMatrix(true, false);
    back.position.copy(root.localToWorld(V(0, 0, BEAM.z)));
    back.position.y = SEAT.top;
    back.quaternion.setFromAxisAngle(up, new THREE.Euler().setFromRotationMatrix(root.matrixWorld, 'YXZ').y);
  };
  return {
    back,
    cast: (from, dir, k, veil) => {
      place();
      cast(from, dir, k, veil);
    },
    off,
    spin: (a) => (uni.rot.value = a),
    settle: (k) => (uni.glow.value = k),
    spot: (from, dir) => {
      place();
      square();
      const { reach, past, tf } = meet(from, dir);
      return { lid: from.clone().addScaledVector(dir, reach), far: from.clone().addScaledVector(dir, tf), past };
    },
    frame,
  };
}
