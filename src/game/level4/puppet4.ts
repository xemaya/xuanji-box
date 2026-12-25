import * as THREE from 'three';
import type { Ctx } from '../ctx';
import { canvasTex, shadowed } from '../mats';
import { faceCanvas, hairBump, hairGeometry, headGeometry, limb, robeGeometry } from './car4';
import { buildMallet, goldMat, skinMat } from './parts4';
import { useL4Tex } from './tex4';

/**
 * 鼓车上的小木偶：和指南车上的木人、水钟里的报时木人是一家，是家里最小的那个。
 * 总角、青布短衣、束腰，两脚分开站着，左手按在腰上，一手高高举着，攥成一个空拳头。
 * 单位是格，脚底在原点，脸朝 +Z，举着的那只手在 +X（鼓车上把他左右反过来装，成了左撇子，扣子因此缝在 -X）。
 */

/** 肩在哪；胳膊伸平时拳心离肩多远（槌和胳膊平行，高出 0.06） */
export const SHOULDER = new THREE.Vector3(0.165, 0.8, 0);
export const FIST = new THREE.Vector3(0, 0.06, 0.4);
/** 胳膊抬多高：举着、落到鼓面上（弧度，水平为 0） */
export const RAISED = 1.18;
export const STRUCK = -0.218;

/** 青布：深靛底子，细密的小团花，旧金线 */
function clothCanvas(): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = '#1f3448';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < S; i += 2) {
    g.fillStyle = `rgba(${i % 4 ? '90,130,150' : '6,12,20'},0.13)`;
    g.fillRect(0, i, S, 1);
    g.fillRect(i, 0, 1, S);
  }
  for (let y = 0; y < 4; y++)
    for (let x = 0; x < 4; x++) {
      const cx = (x + (y % 2 ? 0.5 : 0) + 0.25) * 64, cy = (y + 0.5) * 64;
      g.strokeStyle = 'rgba(190,150,84,0.62)';
      g.lineWidth = 1.5;
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2;
        g.beginPath();
        g.ellipse(cx + Math.cos(a) * 7, cy + Math.sin(a) * 7, 6, 3.4, a, 0, Math.PI * 2);
        g.stroke();
      }
      g.fillStyle = 'rgba(200,160,90,0.7)';
      g.beginPath();
      g.arc(cx, cy, 2.4, 0, Math.PI * 2);
      g.fill();
    }
  for (let i = 0; i < 30; i++) {
    g.fillStyle = `rgba(8,12,18,${0.05 + 0.18 * Math.abs(Math.sin(i * 7.7))})`;
    g.beginPath();
    g.ellipse((i * 97) % S, (i * 61) % S, 8 + (i % 5) * 5, 4 + (i % 3) * 3, i, 0, Math.PI * 2);
    g.fill();
  }
  const t = canvasTex(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 1.6);
  return t;
}

export interface Puppet4 {
  root: THREE.Group;
  /** 右臂：k = 1 举着、0 落在鼓面上 */
  setArm(k: number): void;
  /** 拳头里的鼓槌（先藏着） */
  mallet: THREE.Group;
  /** 空拳头在哪（挂点区用） */
  fist: THREE.Group;
}

export function buildPuppet(ctx: Ctx): Puppet4 {
  void ctx;
  const root = new THREE.Group();
  const robe = new THREE.MeshPhysicalMaterial({ map: clothCanvas(), color: new THREE.Color(1.5, 1.5, 1.5), roughness: 0.8, clearcoat: 0.06, clearcoatRoughness: 0.7, side: THREE.DoubleSide });
  useL4Tex(robe, 'l4_jin', { repeat: [2, 1], bump: 0.004 });
  const inner = new THREE.MeshStandardMaterial({ color: 0x8a3322, roughness: 0.85, side: THREE.DoubleSide });
  const boot = new THREE.MeshPhysicalMaterial({ color: 0x15100d, roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.5 });
  const linen = new THREE.MeshStandardMaterial({ color: 0xb9ab8e, roughness: 0.85 });
  const skin = skinMat();
  const gold = goldMat();
  const ft = faceCanvas();
  const face = new THREE.MeshPhysicalMaterial({ map: ft, bumpMap: ft, bumpScale: 0.7, roughness: 0.52, clearcoat: 0.3, clearcoatRoughness: 0.55 });
  const black = new THREE.MeshPhysicalMaterial({ color: 0x0f0b09, roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.5, bumpMap: hairBump(), bumpScale: 0.8, side: THREE.DoubleSide });
  const add = (o: THREE.Object3D, x = 0, y = 0, z = 0) => {
    o.position.set(x, y, z);
    root.add(o);
    return o;
  };
  const lathe = (pts: [number, number][], m: THREE.Material, seg = 24) => new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg), m);

  // 腿、靴：靴头微翘，裤脚扎着带子
  for (const sx of [-1, 1]) {
    add(lathe([[0.05, 0.06], [0.056, 0.12], [0.062, 0.2], [0.07, 0.3]], linen, 16), sx * 0.085, 0, 0);
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.066, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), boot);
    b.scale.set(0.8, 1.15, 1.6);
    add(b, sx * 0.09, 0, 0.035);
    add(lathe([[0.056, 0.05], [0.06, 0.07], [0.056, 0.1]], boot, 16), sx * 0.085, 0, 0);
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.008, 6, 20).rotateX(Math.PI / 2), gold);
    add(tie, sx * 0.085, 0.115, 0);
  }
  // 短衣：下摆刚过膝，十二道褶；里头露一圈朱红的衬
  const coat = new THREE.Mesh(robeGeometry([[0.245, 0.2], [0.225, 0.3], [0.185, 0.42], [0.158, 0.52], [0.168, 0.6], [0.182, 0.7], [0.17, 0.78], [0.12, 0.84], [0.07, 0.862]], 12, 0.1), robe);
  coat.scale.set(1, 1, 0.8);
  add(coat);
  const lining = new THREE.Mesh(robeGeometry([[0.232, 0.185], [0.21, 0.3]], 12, 0.1), inner);
  lining.scale.set(1, 1, 0.8);
  add(lining);
  const hem = new THREE.Mesh(new THREE.TorusGeometry(0.243, 0.008, 6, 48).rotateX(Math.PI / 2), gold);
  hem.scale.set(1, 1, 0.8);
  add(hem, 0, 0.205, 0);
  // 腰带：两道金边夹一条朱红，正中一只结、两条垂带
  const sash = lathe([[0.166, 0.505], [0.174, 0.51], [0.174, 0.55], [0.166, 0.555]], inner, 36);
  sash.scale.set(1, 1, 0.82);
  add(sash);
  for (const y of [0.505, 0.555]) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.006, 6, 40).rotateX(Math.PI / 2), gold);
    t.scale.set(1, 1, 0.82);
    add(t, 0, y, 0);
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.026, 14, 10), inner);
  knot.scale.set(1.3, 0.9, 0.7);
  add(knot, 0, 0.53, 0.148);
  for (const sx of [-1, 1]) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.19, 0.007), inner);
    add(s, sx * 0.022, 0.43, 0.162);
    s.rotation.set(-0.16, 0, sx * 0.1);
  }
  // 圆领：一圈白、一圈金，右衽上三颗扣
  add(new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.013, 8, 28).rotateX(Math.PI / 2), linen), 0, 0.866, 0.004);
  add(new THREE.Mesh(new THREE.TorusGeometry(0.083, 0.009, 6, 28).rotateX(Math.PI / 2), gold), 0, 0.852, 0.004);
  for (let i = 0; i < 3; i++) add(new THREE.Mesh(new THREE.SphereGeometry(0.0105, 10, 8), gold), -(0.052 + 0.016 * i), 0.79 - 0.075 * i, 0.128 + 0.008 * i);
  // 颈、头。孩子的头大一点
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.056, 0.08, 14), skin), 0, 0.885, 0);
  const head = new THREE.Group();
  add(head, 0, 1.03, 0.01);
  head.scale.set(1.92, 1.72, 1.9);
  // 头往看的人这边偏一点
  head.rotation.set(-0.05, -0.62, 0, 'YXZ');
  head.add(new THREE.Mesh(headGeometry(), face));
  head.add(new THREE.Mesh(hairGeometry(), black));
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), skin);
    ear.scale.set(0.007, 0.024, 0.014);
    ear.position.set(sx * 0.06, -0.012, -0.004);
    ear.rotation.set(0.12, sx * 0.3, 0);
    head.add(ear);
    // 总角：头顶左右各一只圆髻，红绳扎着
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.03, 18, 14), black);
    bun.scale.set(1, 0.95, 1);
    bun.position.set(sx * 0.046, 0.083, -0.014);
    head.add(bun);
    const cord = new THREE.Mesh(new THREE.TorusGeometry(0.021, 0.0052, 6, 20), inner);
    cord.position.set(sx * 0.037, 0.064, -0.011);
    cord.rotation.set(Math.PI / 2, 0, 0);
    cord.rotateY(sx * 0.5);
    head.add(cord);
    // 两腮一点胭脂，旧了
    const blush = new THREE.Mesh(new THREE.CircleGeometry(0.0105, 16), new THREE.MeshBasicMaterial({ color: 0xa8432c, transparent: true, opacity: 0.22, depthWrite: false }));
    blush.position.set(sx * 0.031, -0.02, 0.0645);
    blush.rotation.y = sx * 0.55;
    head.add(blush);
  }

  // ---- 右臂：肩上一根铜轴，整条胳膊绕着它抬
  const arm = new THREE.Group();
  arm.position.copy(SHOULDER);
  root.add(arm);
  {
    const axle = lathe([[0, -0.05], [0.026, -0.05], [0.03, -0.042], [0.03, 0.036], [0.022, 0.046], [0, 0.048]], gold, 18);
    axle.rotation.z = -Math.PI / 2;
    axle.position.x = 0.03;
    arm.add(axle);
    arm.add(new THREE.Mesh(new THREE.SphereGeometry(0.076, 18, 14), robe));
    // 袖子往肘上褪，袖口敞着，露出一截小臂
    const NT = 14, NA = 40, p: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i <= NT; i++)
      for (let j = 0; j <= NA; j++) {
        const t = i / NT, th = (j / NA) * Math.PI * 2;
        const r = 0.07 + 0.034 * t * t + 0.008 * Math.sin(th * 7 + t * 3) * t;
        // 褪下来的褶：越靠肩越堆
        const ruck = 0.007 * Math.sin(t * 24) * (1 - t);
        p.push((r + ruck) * Math.sin(th), (r + ruck) * Math.cos(th) - 0.018 * t * (Math.cos(th) < 0 ? 1 : 0), 0.24 * t);
        uv.push((j / NA) * 1.4, t * 0.6);
      }
    for (let i = 0; i < NT; i++)
      for (let j = 0; j < NA; j++) {
        const a = i * (NA + 1) + j, b = a + NA + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    arm.add(new THREE.Mesh(geo, robe));
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.103, 0.009, 6, 36), gold);
    cuff.position.set(0, -0.006, 0.238);
    arm.add(cuff);
    const lin = lathe([[0.05, 0], [0.092, 0.02]], inner, 24);
    lin.rotation.x = Math.PI / 2;
    lin.position.z = 0.21;
    arm.add(lin);
    const fore = lathe([[0.046, 0], [0.043, 0.1], [0.035, 0.17], [0.034, 0.2]], skin, 18);
    fore.rotation.x = Math.PI / 2;
    fore.position.z = 0.18;
    arm.add(fore);
    const bangle = new THREE.Mesh(new THREE.TorusGeometry(0.0395, 0.0085, 8, 26), gold);
    bangle.position.z = 0.335;
    arm.add(bangle);
  }
  // ---- 拳头：四根手指一圈圈环着中间的空眼，拇指压在外头。没有槌的时候，看得穿那个眼
  const fist = new THREE.Group();
  fist.position.copy(FIST);
  arm.add(fist);
  {
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.052, 18, 14), skin);
    palm.scale.set(0.95, 0.62, 1.35);
    palm.position.set(0, -0.046, -0.004);
    fist.add(palm);
    for (let i = 0; i < 4; i++) {
      const z = 0.052 - i * 0.034;
      const r = 0.0185 - 0.0012 * Math.abs(i - 1);
      const f = new THREE.Mesh(new THREE.TorusGeometry(0.041, r, 9, 22, Math.PI * 1.62), skin);
      f.rotation.z = -Math.PI * 0.4;
      f.position.z = z;
      fist.add(f);
      for (const a of [-0.4 * Math.PI, 0.2, 1.22 * Math.PI]) {
        const k = new THREE.Mesh(new THREE.SphereGeometry(r * 1.07, 10, 8), skin);
        k.position.set(Math.cos(a) * 0.041, Math.sin(a) * 0.041, z);
        fist.add(k);
      }
    }
    limb(fist, [new THREE.Vector3(-0.036, -0.044, 0.03), new THREE.Vector3(-0.05, -0.005, 0.066), new THREE.Vector3(-0.026, 0.036, 0.08), new THREE.Vector3(0.006, 0.046, 0.078)], [0.018, 0.0165, 0.0155], skin);
  }
  const mallet = buildMallet();
  mallet.visible = false;
  fist.add(mallet);

  // ---- 左臂：叉着腰
  {
    const up = new THREE.Group();
    up.position.set(-0.155, 0.775, 0);
    const a = lathe([[0.066, 0], [0.07, -0.1], [0.082, -0.2], [0.09, -0.235]], robe, 22);
    up.add(a);
    up.rotation.z = -0.62;
    root.add(up);
    const elbow = new THREE.Vector3(-0.3, 0.585, -0.005), hip = new THREE.Vector3(-0.175, 0.5, 0.075);
    const dir = hip.clone().sub(elbow);
    const fore = lathe([[0.08, -0.03], [0.074, 0.02], [0.056, dir.length() * 0.62]], robe, 20);
    fore.position.copy(elbow);
    fore.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    root.add(fore);
    const el = new THREE.Mesh(new THREE.SphereGeometry(0.08, 16, 12), robe);
    el.position.copy(elbow);
    root.add(el);
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.007, 6, 24), gold);
    cuff.position.copy(elbow).addScaledVector(dir, 0.62);
    cuff.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.clone().normalize());
    root.add(cuff);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.044, 14, 10), skin);
    hand.scale.set(0.8, 0.9, 1.15);
    hand.position.copy(hip);
    root.add(hand);
    for (let i = 0; i < 4; i++) {
      const y = 0.53 - i * 0.02;
      limb(root, [new THREE.Vector3(-0.182, y, 0.098), new THREE.Vector3(-0.148, y - 0.004, 0.12), new THREE.Vector3(-0.116, y - 0.006, 0.128)], [0.0115, 0.0105], skin);
    }
  }
  shadowed(root);
  const setArm = (k: number) => {
    arm.rotation.x = -(STRUCK + (RAISED - STRUCK) * k);
  };
  setArm(1);
  return { root, setArm, mallet, fist };
}
