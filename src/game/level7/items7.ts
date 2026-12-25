import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ItemDef } from '../items';
import { shadowed } from '../mats';
import { buildWing, figMats } from './figure7';
import { buildJing } from './jing7';
import { buildFan } from './limbs7';
import { L7_ITEM, type Organ } from './logic';
import { buildOrgan } from './organs7';
import { useL7Tex } from './tex7';

/**
 * 菱花棂格的实体（G4 第 6 条：原来是两层贴了镂空图的薄片，棂条没有厚度）。照 lattice() 那张图的布局，单位换成米：
 * 外框、两向斜交的棂条（夹在框里、断在圆光外沿）、交点的小圆花、正中的圆光（外圈一道环，里面一块圆板；
 * rosette 时圆板上镂八瓣团花）。厚度：框 0.026、棂 0.018、圆花和圆光比棂凸一点。返回合成一份的几何（z 朝外）。
 */
function latticeGeo(side: number, ph: number, rosette: boolean): THREE.BufferGeometry {
  const W = 512;
  const H = 840;
  const sx = side / W;
  const sy = ph / H;
  const s = (sx + sy) / 2;
  const X = (px: number) => (px / W - 0.5) * side;
  const Y = (py: number) => (0.5 - py / H) * ph;
  const parts: THREE.BufferGeometry[] = [];
  const box = (cx: number, cy: number, w: number, h: number, d: number, rot = 0, z = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.rotateZ(rot);
    g.translate(cx, cy, z);
    parts.push(g);
  };
  const FR = 26;
  // 外框
  box(X(FR / 2), 0, FR * sx, ph, 0.026);
  box(X(W - FR / 2), 0, FR * sx, ph, 0.026);
  box(0, Y(FR / 2), side, FR * sy, 0.026);
  box(0, Y(H - FR / 2), side, FR * sy, 0.026);
  // 斜交的棂条：先夹进框里（两头伸进框半根棂宽，断口藏在框里），再在圆光的环中间断开
  const cx = W / 2;
  const cy = H / 2;
  const RC = 140;
  const inner = { x0: FR - 10, x1: W - FR + 10, y0: FR - 10, y1: H - FR + 10 };
  const segs: [number, number, number, number][] = [];
  const clipRect = (ax: number, ay: number, bx: number, by: number): [number, number] | null => {
    let t0 = 0;
    let t1 = 1;
    const dx = bx - ax;
    const dy = by - ay;
    for (const [p, q] of [
      [-dx, ax - inner.x0],
      [dx, inner.x1 - ax],
      [-dy, ay - inner.y0],
      [dy, inner.y1 - ay],
    ]) {
      if (p === 0) {
        if (q < 0) return null;
        continue;
      }
      const r = q / p;
      if (p < 0) t0 = Math.max(t0, r);
      else t1 = Math.min(t1, r);
    }
    return t0 < t1 ? [t0, t1] : null;
  };
  const step = 128;
  for (let k = -H; k < W + H; k += step)
    for (const [ax, ay, bx, by] of [
      [k, 0, k + H, H],
      [k, H, k + H, 0],
    ]) {
      const c = clipRect(ax, ay, bx, by);
      if (!c) continue;
      // 和圆光的交
      const dx = bx - ax;
      const dy = by - ay;
      const fx = ax - cx;
      const fy = ay - cy;
      const A = dx * dx + dy * dy;
      const B = 2 * (fx * dx + fy * dy);
      const C = fx * fx + fy * fy - RC * RC;
      const disc = B * B - 4 * A * C;
      const spans: [number, number][] = [];
      if (disc <= 0) spans.push(c);
      else {
        const r1 = (-B - Math.sqrt(disc)) / (2 * A);
        const r2 = (-B + Math.sqrt(disc)) / (2 * A);
        if (c[0] < r1) spans.push([c[0], Math.min(c[1], r1)]);
        if (c[1] > r2) spans.push([Math.max(c[0], r2), c[1]]);
      }
      for (const [t0, t1] of spans) if (t1 - t0 > 1e-3) segs.push([ax + dx * t0, ay + dy * t0, ax + dx * t1, ay + dy * t1]);
    }
  for (const [ax, ay, bx, by] of segs) {
    const x0 = X(ax);
    const y0 = Y(ay);
    const x1 = X(bx);
    const y1 = Y(by);
    const len = Math.hypot(x1 - x0, y1 - y0);
    box((x0 + x1) / 2, (y0 + y1) / 2, len, 20 * s, 0.018, Math.atan2(y1 - y0, x1 - x0), -0.002);
  }
  // 交点的小圆花：一粒扁圆柱，比棂凸一点
  for (let y = 0; y <= H + step; y += step / 2)
    for (let x = ((y / (step / 2)) % 2) * (step / 2); x <= W + step; x += step) {
      if (x < FR + 12 || x > W - FR - 12 || y < FR + 12 || y > H - FR - 12) continue;
      if (Math.hypot(x - cx, y - cy) < 150 + 17) continue;
      const g = new THREE.CylinderGeometry(17 * s, 17 * s, 0.024, 16);
      g.rotateX(Math.PI / 2);
      g.translate(X(x), Y(y), 0);
      parts.push(g);
    }
  // 圆光：外环 + 里面的圆板
  const ext = (shape: THREE.Shape, d: number, z: number) => {
    const g = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.0015, bevelSegments: 1, curveSegments: 48 });
    g.translate(X(cx), Y(cy), z - d / 2);
    // 挤出体的 UV 是米，乘大一点，木纹才和棂条一样密
    const uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 7, uv.getY(i) * 7);
    parts.push(g);
  };
  const ring = new THREE.Shape().absarc(0, 0, 150 * s, 0, Math.PI * 2, false);
  ring.holes.push(new THREE.Path().absarc(0, 0, 128 * s, 0, Math.PI * 2, true));
  ext(ring, 0.024, 0);
  const disc = new THREE.Shape().absarc(0, 0, 116 * s, 0, Math.PI * 2, false);
  if (rosette) {
    // 八瓣团花镂空：瓣心离中心 62、长半轴 36（不和中间的花心、相邻的瓣叠），花心一个小孔
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      disc.holes.push(new THREE.Path().absellipse(Math.sin(a) * 62 * s, Math.cos(a) * 62 * s, 17 * s, 36 * s, 0, Math.PI * 2, true, -a));
    }
    disc.holes.push(new THREE.Path().absarc(0, 0, 11 * s, 0, Math.PI * 2, true));
  }
  ext(disc, 0.018, -0.001);
  const flat = parts.map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    n.clearGroups();
    for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k);
    return n;
  });
  const merged = mergeGeometries(flat, false)!;
  parts.forEach((g) => g.dispose());
  return merged;
}

/**
 * 一片莲瓣（G4 第 6 条：原来是压扁的球，看着是一圈鼓包）：宽身、尖头的莲瓣轮廓挤出一片，瓣心再凸一片小的（宝装莲瓣的双线，
 * 小的那片描金，斜着看也认得出瓣形），顺着长往外翻一点。瓣根在原点，瓣尖朝 +y，正面朝 +z。返回 [木瓣, 金瓣心]。
 */
function petalGeo(): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const L = 0.12;
  const outline = (k: number) => {
    const sh = new THREE.Shape();
    const w = 0.042 * k;
    const l = L * k;
    sh.moveTo(-0.014 * k, 0);
    sh.bezierCurveTo(-0.03 * k, 0.004 * k, -w, 0.03 * k, -w * 0.96, 0.052 * k);
    sh.bezierCurveTo(-w * 0.9, 0.08 * k, -0.012 * k, 0.09 * k, 0, l);
    sh.bezierCurveTo(0.012 * k, 0.09 * k, w * 0.9, 0.08 * k, w * 0.96, 0.052 * k);
    sh.bezierCurveTo(w, 0.03 * k, 0.03 * k, 0.004 * k, 0.014 * k, 0);
    sh.closePath();
    return sh;
  };
  const opts = (d: number) => ({ depth: d, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2, curveSegments: 14 });
  const outer = new THREE.ExtrudeGeometry(outline(1), opts(0.006));
  const inner = new THREE.ExtrudeGeometry(outline(0.6), { ...opts(0.003), bevelThickness: 0.002, bevelSize: 0.002 });
  inner.translate(0, 0.024, 0.008);
  // 顺着长往外翻一点（z 随 y² 增加），瓣尖微翘，不翘成一圈飞边
  for (const g of [outer, inner]) {
    g.clearGroups();
    const pos = g.getAttribute('position');
    const uv = g.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / L;
      pos.setZ(i, pos.getZ(i) + 0.008 * y * y);
      uv.setXY(i, uv.getX(i) * 9, uv.getY(i) * 9);
    }
    g.computeVertexNormals();
  }
  return [outer, inner];
}

/** 第七关的物品：废心取出来的那颗灯笼木心（提议给第八关鲁班锁当锁心，第八关没开工，只是提议） */
const MUXIN: ItemDef = {
  id: L7_ITEM.xin,
  name: '木心',
  desc: '铜人胸中的那颗心：黄杨木镂成一盏八角小灯笼，八面菱花棂，正面圆光里镂一朵团花，上下各一圈莲瓣。芯里还温着一点光。拿出来以后，它就不说话了。',
  // 第三轮美术评审：检视时木心只占画宽四分之一、和身后的铜袍叠在一起——放大、背景压得更暗。
  // 原来放大到 1.75（冷玩 2026-12-12 D7；浏览器里看过）：灯身占了画高九成，名字和说明整块压在亮着的菱花棂上；
  // 收到 1.3（约占画宽三成）：灯身在字的上面，只有底下一圈莲瓣和座落在字后面，有共用样式的深色衬底垫着
  examine: { scale: 1.3, dim: 0.92 },
  build: (m) => {
    const g = new THREE.Group();
    // 黄杨木：包浆的暖黄（G3 美术评审：第一版发白、像松木灯罩。近观的灯很亮，贴图又偏橙，乘一个很暗的暖色才不白）
    // 白的主要是镜面：近观的环境图反在清漆和底层镜面上，整件发成奶白；两样都压下去，木色才出来
    // 第三轮美术评审：还是发浅、像浅色夹板——压深到琥珀蜜色。浅的大头其实不是木色：正面那块平的棂板正对着近观的主光，
    // 整块落在镜面高光里，发成一片奶白；镜面、清漆再压一档、糙度提上去，底色才看得出（底色本身只压了一点、多给一点红黄）
    const wood = new THREE.MeshPhysicalMaterial({ map: m.tex.wood, color: new THREE.Color(0.62, 0.48, 0.3), roughness: 0.75, specularIntensity: 0.05, clearcoat: 0.05, clearcoatRoughness: 0.4, envMapIntensity: 0.5 });
    // 木纹细一级（G4 第 6 条：黄杨的纹太粗，像一块大木头上切下来的）
    useL7Tex(wood, 'l7_boxwood', { repeat: [2.6, 2.6], bump: 0.9 });
    void Promise.resolve().then(() => wood.color.setRGB(0.19, 0.104, 0.04));
    // 灯笼里的芯：拿出来以后只剩一点余温的暗光（第二轮美术评审：镂空里一片黑，看不出是灯笼）；胸中那颗由 figure7 换成会亮的
    // 第三轮之后：0.35 时芯的光从棂眼里透出来、再一泛光，正面整块棂板发白——压到只剩一点余温
    const dark = new THREE.MeshStandardMaterial({ color: 0x24160c, roughness: 0.9, emissive: 0xff8a30, emissiveIntensity: 0.18 });

    const N = 8;
    const R = 0.34; // 八角的边心距
    const PH = 0.46; // 棂格高
    const side = 2 * R * Math.tan(Math.PI / N);
    // 棂格是实的（G4 第 6 条）：框、棂条、圆花、圆光都有厚度，一面棂一份几何，八面共用
    const plain = latticeGeo(side, PH, false);
    const xin = latticeGeo(side, PH, true);
    const lat = wood.clone();
    useL7Tex(lat, 'l7_boxwood', { repeat: [1.5, 1.5], bump: 0.6 });
    void Promise.resolve().then(() => lat.color.setRGB(0.176, 0.096, 0.036));
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const p = new THREE.Mesh(i === 0 ? xin : plain, lat);
      // 厚度的中线落在原来两层薄片中间
      p.position.set(Math.sin(a) * (R - 0.009), 0, Math.cos(a) * (R - 0.009));
      p.rotation.y = a;
      g.add(p);
      // 角柱
      const b = a + Math.PI / N;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.036, PH + 0.02, 0.036), wood);
      const rc = R / Math.cos(Math.PI / N);
      post.position.set(Math.sin(b) * rc, 0, Math.cos(b) * rc);
      post.rotation.y = b;
      g.add(post);
    }
    // 木胎（棂后的暗处），小一圈
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, PH - 0.04, 24), dark);
    // 铜人胸里那一颗用同一个模型：它把这一件换成会亮的芯（figure7 的 heartLantern）
    core.userData.heartCore = true;
    g.add(core);
    // 上下八角金箍：八段的圆环就是八角
    for (const y of [-PH / 2 - 0.01, PH / 2 + 0.01]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(R / Math.cos(Math.PI / N) + 0.006, 0.018, 8, N), m.gold);
      ring.rotation.x = Math.PI / 2;
      ring.rotation.z = Math.PI / N + Math.PI / 2;
      ring.position.y = y;
      g.add(ring);
    }
    // 上下盖：八角的覆斗，外面一圈莲瓣
    const petalG = petalGeo();
    for (const s of [1, -1]) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.16, R / Math.cos(Math.PI / N) + 0.01, 0.14, N, 1), wood);
      cap.rotation.y = Math.PI / N;
      cap.position.y = s * (PH / 2 + 0.085);
      if (s < 0) cap.rotation.x = Math.PI;
      g.add(cap);
      // 莲瓣贴着覆斗的斜面，从颈下往外沿开（上盖覆莲、下盖仰莲，瓣根都在颈那头，瓣尖朝箍）
      const r0 = R / Math.cos(Math.PI / N) + 0.01;
      const slope = Math.atan2(r0 - 0.16, 0.14);
      const t = 0.8; // 瓣根在斜面上离外沿多远（0 外沿、1 颈）
      for (let i = 0; i < N * 2; i++) {
        const a = (i / (N * 2)) * Math.PI * 2 + Math.PI / (N * 2);
        const out = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
        const up = out.clone().multiplyScalar(Math.sin(slope)).add(new THREE.Vector3(0, -s * Math.cos(slope), 0)).normalize();
        const nrm = out.clone().multiplyScalar(Math.cos(slope)).add(new THREE.Vector3(0, s * Math.sin(slope), 0)).normalize();
        const right = up.clone().cross(nrm);
        const petal = new THREE.Mesh(petalG[0], wood);
        petal.add(new THREE.Mesh(petalG[1], m.gold));
        petal.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, nrm));
        petal.position
          .copy(out)
          .multiplyScalar(r0 - t * (r0 - 0.16))
          .setY(s * (PH / 2 + 0.015 + t * 0.14))
          .addScaledVector(nrm, 0.004);
        g.add(petal);
      }
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.15, 0.06, 24), wood);
      neck.position.y = s * (PH / 2 + 0.18);
      if (s < 0) neck.rotation.x = Math.PI;
      g.add(neck);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.014, 8, 32), m.gold);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = s * (PH / 2 + 0.21);
      g.add(collar);
    }
    // 顶上一颗金莲苞，底下一粒金坠
    const bud = new THREE.Mesh(new THREE.SphereGeometry(0.07, 20, 14), m.gold);
    bud.scale.set(1, 1.35, 1);
    bud.position.y = PH / 2 + 0.3;
    g.add(bud);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.1, 16), m.gold);
    tip.position.y = PH / 2 + 0.42;
    g.add(tip);
    const drop = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12), m.gold);
    drop.position.y = -PH / 2 - 0.26;
    g.add(drop);
    g.rotation.z = 0.18;
    g.rotation.y = -0.35;
    return shadowed(g);
  },
};

const tilt = (o: THREE.Object3D, x: number, y = 0, z = 0) => {
  const g = new THREE.Group();
  o.rotation.set(x, y, z);
  g.add(o);
  return shadowed(g);
};
const organ = (id: string, name: string, o: Exclude<Organ, '心'>, desc: string): ItemDef => ({
  id, name, desc,
  build: (m) => {
    const M = figMats(m);
    return tilt(buildOrgan(o, M.boxwood, M.gold), -0.15, -0.35);
  },
});
export const ITEMS7: Record<string, ItemDef> = {
  [L7_ITEM.xin]: MUXIN,
  // 拆散的七样零件：和铜人身上的是同一件模型。都藏在它自己身上
  shen7: organ('shen7', '木肾', '肾', '一对黄杨木腰子，中间一道金环连着，并排像两只脚窝。'),
  gan7: organ('gan7', '木肝', '肝', '黄杨木雕的，一大叶压着一小叶，一头圆，一头收尖，底下坠着一粒金胆。'),
  pi7: organ('pi7', '木脾', '脾', '黄杨木雕的一弯长月，上下各箍着一道金线。'),
  fei7: organ('fei7', '木肺', '肺', '两瓣黄杨木，中间一截带箍的小气管，把它们连在一起。'),
  xin7: { ...MUXIN, id: 'xin7', desc: '黄杨木镂成的一盏八角小灯笼，八面菱花棂，上下各一圈莲瓣。芯是凉的，还没有亮。' },
  chi7: {
    id: 'chi7',
    name: '铜条',
    desc: '一根细长的漆铜片，往梢头放宽，梢上包着金。根上一截方榫，不像是腰带上的东西。',
    build: (m) => {
      const M = figMats(m);
      // 漆面在黑底的物品格里看不见：换成退了漆的铜色，厚一点
      const bare = new THREE.MeshStandardMaterial({ color: 0x8a5a2c, metalness: 0.55, roughness: 0.42 });
      const w = buildWing(bare, M.gold, M.goldDim);
      w.scale.set(1, 1.7, 1.7);
      w.children.forEach((c) => c.translateX(-0.5));
      return tilt(w, 0.35, 0.25, 0.42);
    },
  },
  shan7: {
    id: 'shan7',
    name: '折扇',
    desc: '一把折扇，大骨是黑漆嵌金的，绢面上画着两只鹤，飞在海日上头。柄是两截套筒，能折回来。',
    build: (m) => {
      const f = buildFan(figMats(m));
      f.set(0.62);
      f.stow(0.35);
      f.root.children.forEach((c) => (c.position.y += 0.45));
      return tilt(f.root, 0, -0.3, 2.5);
    },
  },
  // 第八关：它醒过来，把护心镜解下来递给你
  jing8: {
    id: 'jing8',
    name: '护心镜',
    desc: '铜人胸前那只扁圆的铜盒，面上盘着一条整龙。里头空了：心，它自己留着。',
    build: (m) => {
      const j = buildJing(figMats(m), false);
      j.turn([0, 0]);
      j.bright(0.7);
      j.root.position.set(0, 0, -0.06);
      return tilt(j.root, -0.12, -0.4);
    },
  },
};
