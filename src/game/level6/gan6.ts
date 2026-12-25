import * as THREE from 'three';
import { arcGeometry, Pile, place } from '../level3/craft3';
import type { Mats } from '../mats';
import { padMat } from '../repair';
import { crossed, HOOKS_START, LEVER, MUTE, ROWS, type Hooks } from './logic';
import { addMallet, HEAD_HALF, MALLET_L, stuff, chip } from './parts6';
import { COCK, CORD_AT, GAP_X, GAP_Z, HINGE_Y, LEVER_Y, LIFT_ANG, polar, rowY, tail, TAIL_R, TIP_R, YOKE_R } from './size6';

/**
 * 杆、绳、槌：鼓身上的钉把杆的里头那端顶起来，外头那端往下一沉，绳就把槌往外扳开；
 * 钉子一过，杆落下去，槌也落下去，敲在钟上。
 *
 * 七根杆围在鼓身背后的一道弯横木上，里头那端各垂一根指头，正压着自己那一行钉。
 * 所有的动作都在这里按游戏时间走，槌碰到钟的那一刻回调 onHit。
 */

/** 槌从扳开到落在钟上多久 */
const FALL = 0.088;
/** 平时槌头离钟还有一点缝 */
const REST = 0.02;

export interface HitPoint {
  /** 正中、左小鸟、右小鸟（架子坐标）；玉磬只有正中一处 */
  at: THREE.Vector3[];
}

export interface Gan {
  root: THREE.Group;
  /** 钉子这会儿把第 k 根杆抬起几成（0 … 1）。每帧由鼓身写进来 */
  lift: number[];
  /** 钉子过去了：杆落下去，槌跟着落。hand 是用手压的杆 */
  drop(k: number, hand?: boolean): void;
  /** 用手敲：按下扬槌、松开落槌。part 0 正中 1 左 2 右；far 往外扳多开（1 是平常那么开） */
  raise(k: number, part?: number, far?: number): void;
  tap(k: number, part?: number): void;
  /** 用手压着第 k 根杆的外头那端（0 … 1） */
  press(k: number, v: number): void;
  /** 槌已经碰着了（别处叫它响，声音不等槌）：只弹开那一下 */
  bounce(k: number, part?: number): void;
  /** 拽一下绳：槌往外一扬又放回去，不敲 */
  tug(k: number): void;
  /** 亮出第 k 只钩（-1 收掉） */
  mark(k: number): void;
  setHooks(h: Hooks): void;
  /** 正拖着的那根绳头跟着指头走；null 放手 */
  hold(hook: number, at: THREE.Vector3 | null): void;
  /** 第 k 根杆上的那根绳亮起来几成（同一时刻只亮一根；-1 收掉） */
  glow(k: number, v?: number): void;
  /** 绳绷紧、颤一下；amp 1 是理直了那一下，0.4 是被拽了一下 */
  twang(cord: number, amp?: number): void;
  /** 第三口钟那支槌插上去的地方 */
  socket: THREE.Group;
  /** 槌扳开得多大：1 是平常，它自己奏曲子的时候大一倍，左右也荡开一点，远处看得见 */
  wide: number;
  /** 有没有槌 */
  armed: (k: number) => boolean;
  /** 杆头绳结上的点区（跟着杆走）；绳身靠杆这一大半的、靠槌那一小半的（跟着绳弯）；杆的；槌的 */
  pads: THREE.Mesh[];
  cordHits: THREE.Group[];
  cordTops: THREE.Group[];
  leverHits: THREE.Group[];
  malletHits: THREE.Group[];
  /** 第 k 只钩的世界坐标 */
  hookAt(k: number): THREE.Vector3;
  /** 槌落在钟上。hand 是用手敲的 */
  onHit: (k: number, part: number, hand: boolean) => void;
  /** 没有槌头的那支空落了一下 */
  onMiss: (k: number, hand: boolean) => void;
  update(dt: number): void;
}

const instancedFrom = (p: Pile, n: number, root: THREE.Object3D): THREE.InstancedMesh[] => {
  const tmp = new THREE.Group();
  return p.build(tmp).map((m) => {
    const i = new THREE.InstancedMesh(m.geometry, m.material as THREE.Material, n);
    i.castShadow = i.receiveShadow = true;
    i.frustumCulled = false;
    root.add(i);
    return i;
  });
};

export function buildGan(mats: Mats, points: HitPoint[], lacquer: THREE.Material): Gan {
  const root = new THREE.Group();
  const s = stuff(mats);

  // =====================================================================
  //  弯横木和它的几根脚
  // =====================================================================
  {
    const p = new Pile();
    const [a0, a1] = [LEVER[6] - 13, LEVER[0] + 12].map((d) => ((d + 90) * Math.PI) / 180);
    const bar = arcGeometry([[YOKE_R - 0.15, -0.09], [YOKE_R - 0.12, -0.12], [YOKE_R + 0.12, -0.12], [YOKE_R + 0.15, -0.09], [YOKE_R + 0.15, 0.05], [YOKE_R + 0.12, 0.08], [YOKE_R - 0.12, 0.08], [YOKE_R - 0.15, 0.05]], a0, a1, 44, 2.6);
    p.add(lacquer, bar.rotateX(-Math.PI / 2), place([0, LEVER_Y - 0.26, 0]));
    for (const dy of [-0.075, 0.045]) for (const r of [YOKE_R - 0.153, YOKE_R + 0.153]) {
      p.add(mats.gold, arcGeometry([[r - 0.006, -0.012], [r + 0.006, -0.012], [r + 0.006, 0.012], [r - 0.006, 0.012]], a0, a1, 44, 1.1).rotateX(-Math.PI / 2), place([0, LEVER_Y - 0.28 + dy, 0]));
    }
    const legs = [LEVER[6] - 11, LEVER[6] + 34, 4.5, 46.5, LEVER[0] + 10];
    for (const d of legs) {
      const at = polar(d, YOKE_R);
      const top = LEVER_Y - 0.38;
      p.turned(lacquer, [[0, 0.42], [0.13, 0.42], [0.115, 0.6], [0.095, 1.2], [0.1, 2.0], [0.085, 2.9], [0.105, top - 0.16], [0.1, top - 0.1], [0, top - 0.1]], [at.x, 0, at.z], 'y', 18);
      p.turned(mats.bronze, [[0, 0], [0.34, 0], [0.36, 0.05], [0.34, 0.1], [0.24, 0.17], [0.2, 0.3], [0.17, 0.44], [0.13, 0.47], [0, 0.47]], [at.x, 0, at.z], 'y', 22);
      p.turned(mats.bronze, [[0, top - 0.16], [0.12, top - 0.16], [0.15, top - 0.1], [0.2, top - 0.02], [0.2, top + 0.02], [0, top + 0.02]], [at.x, 0, at.z], 'y', 20);
      for (const y of [1.9, 2.02]) p.hoop(mats.gold, 0.103, 0.012, [at.x, y, at.z], 'y', 20, 6);
    }
    // 每根杆底下一副铜叉
    LEVER.forEach((d) => {
      const m = new THREE.Matrix4().makeRotationY(((d + 90) * Math.PI) / 180).setPosition(polar(d, YOKE_R, 0));
      for (const z of [-1, 1]) {
        const g = chip(0.16, 0.3, 0.035);
        p.add(mats.bronze, g, m.clone().multiply(place([0, LEVER_Y - 0.06, z * 0.095])));
        p.add(mats.gold, new THREE.SphereGeometry(0.036, 10, 8), m.clone().multiply(place([0, LEVER_Y, z * 0.118])));
      }
      p.add(mats.bronze, chip(0.3, 0.05, 0.3), m.clone().multiply(place([0, LEVER_Y - 0.185, 0])));
    });
    p.build(root);
  }

  // =====================================================================
  //  杆、指头。杆自己的坐标：支点在原点，+X 朝外
  // =====================================================================
  const inner = YOKE_R - TIP_R;
  const outer = TAIL_R - YOKE_R;
  const lever = (() => {
    const p = new Pile();
    p.block(s.rod, [inner + outer - 0.14, 0.15, 0.115], [(outer - inner) / 2, 0, 0], { c: 0.018, shape: (v) => (v.y *= 1.12 - 0.36 * Math.abs(v.x + (outer - inner) / 2) / 1.3) });
    // 两头铜箍、支点铜箍
    p.block(mats.bronze, [0.2, 0.135, 0.145], [-inner + 0.05, 0, 0], { c: 0.012 });
    p.block(mats.bronze, [0.18, 0.13, 0.145], [outer - 0.1, 0, 0], { c: 0.012 });
    p.block(mats.bronze, [0.14, 0.2, 0.14], [0, 0, 0], { c: 0.012 });
    // 杆尾的小钩
    p.add(mats.gold, new THREE.TorusGeometry(0.085, 0.022, 7, 18, Math.PI * 1.45).rotateZ(-Math.PI * 0.2), place([outer + 0.02, -0.1, 0]));
    p.rod(mats.gold, 0.02, 0.1, [outer - 0.02, -0.06, 0]);
    return instancedFrom(p, ROWS, root);
  })();
  const finger = (() => {
    const p = new Pile();
    // 单位长的一根，用的时候按行高拉长
    p.add(mats.bronze, chip(0.05, 1, 0.075).translate(0, -0.5, 0));
    return instancedFrom(p, ROWS, root);
  })();
  const foot = (() => {
    const p = new Pile();
    const sh = new THREE.Shape([[-0.25, 0.1], [-0.25, 0.05], [0, -0.15], [0.25, 0.05], [0.25, 0.1]].map(([a, b]) => new THREE.Vector2(a, b)));
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.26, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 1 });
    // 挤出方向（+z）转到朝里（-x），形状的横向落在切向
    p.add(mats.gold, g.rotateY(-Math.PI / 2).translate(0.03, 0, 0));
    p.block(mats.bronze, [0.1, 0.16, 0.13], [0, 0.1, 0], { c: 0.01 });
    return instancedFrom(p, ROWS, root);
  })();

  // =====================================================================
  //  槌：横梁前脸伸出一副铜叉，吊着一根杆，杆底下一只铜套，套里插着槌
  // =====================================================================
  /** 每支槌的转轴、杆长 */
  const arms = points.map((pt, k) => {
    const hit = pt.at[0];
    const hinge = new THREE.Vector3(hit.x + GAP_X, HINGE_Y, hit.z + HEAD_HALF + 0.045 + GAP_Z);
    const len = HINGE_Y - hit.y;
    return { hinge, len, side: pt.at.map((q) => (k === 6 ? 0 : Math.atan2(q.x - hit.x, len))), deep: pt.at.map((q) => (hit.z - q.z) / len) };
  });
  {
    const p = new Pile();
    // 架子横梁的前脸在 z = 0.31
    const face = GAP_Z + 0.31;
    for (const a of arms) {
      const d = a.hinge.z - face;
      for (const x of [-0.1, 0.1]) p.block(mats.bronze, [0.05, 0.13, d + 0.12], [a.hinge.x + x, HINGE_Y + 0.02, face + d / 2 + 0.03], { c: 0.01, shape: (v) => (v.y *= 1.25 - (0.5 * (v.z + d / 2)) / d) });
      p.block(mats.bronze, [0.36, 0.36, 0.05], [a.hinge.x, HINGE_Y + 0.08, face + 0.02], { c: 0.014 });
      for (const [x, y] of [[-0.13, 0.13], [0.13, 0.13], [-0.13, -0.13], [0.13, -0.13]]) p.nail(mats.gold, 0.028, [a.hinge.x + x, HINGE_Y + 0.08 + y, face + 0.045]);
      p.rod(mats.gold, 0.026, 0.3, [a.hinge.x, HINGE_Y, a.hinge.z], 'x', 10);
    }
    p.build(root);
  }
  const armRod = (() => {
    const p = new Pile();
    p.add(s.rod, new THREE.CylinderGeometry(0.034, 0.034, 1, 10).translate(0, -0.5, 0));
    return instancedFrom(p, ROWS, root);
  })();
  const armFit = (() => {
    const p = new Pile();
    p.block(mats.bronze, [0.1, 0.18, 0.1], [0, -0.03, 0], { c: 0.014 });
    // 拴绳的铜环
    p.turned(mats.bronze, [[0, -0.05], [0.05, -0.05], [0.056, 0], [0.05, 0.05], [0, 0.05]], [0, -CORD_AT, 0], 'y', 14);
    p.hoop(mats.gold, 0.055, 0.016, [0, -CORD_AT, 0.1], 'x', 16, 6);
    return instancedFrom(p, ROWS, root);
  })();
  const sock = (() => {
    const p = new Pile();
    p.turned(mats.bronze, [[0.036, -0.1], [0.062, -0.1], [0.066, -0.07], [0.056, -0.05], [0.056, 0.1], [0.066, 0.12], [0.066, 0.15], [0.036, 0.17]], [0, 0, 0], 'y', 16);
    p.hoop(mats.gold, 0.06, 0.012, [0, 0.02, 0], 'y', 18, 6);
    // 套口黑洞洞的，看得出是空的
    p.add(mats.iron, new THREE.CircleGeometry(0.045, 14).rotateX(Math.PI / 2), place([0, -0.085, 0]));
    return instancedFrom(p, ROWS, root);
  })();
  const mallet = (() => {
    const p = new Pile();
    addMallet(p, mats);
    return instancedFrom(p, ROWS, root);
  })();
  const socket = new THREE.Group();
  socket.matrixAutoUpdate = false;
  root.add(socket);

  // =====================================================================
  //  红绳：一件网格，七根一起画
  // =====================================================================
  const SEG = 16;
  const RAD = 6;
  const CORD_R = 0.028;
  const N = ROWS * (SEG + 1) * RAD;
  const pos = new Float32Array(N * 3);
  const nor = new Float32Array(N * 3);
  const cordGeo = new THREE.BufferGeometry();
  cordGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  cordGeo.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
  {
    const idx: number[] = [];
    for (let c = 0; c < ROWS; c++)
      for (let i = 0; i < SEG; i++)
        for (let j = 0; j < RAD; j++) {
          const o = c * (SEG + 1) * RAD;
          const a = o + i * RAD + j;
          const b = o + i * RAD + ((j + 1) % RAD);
          idx.push(a, a + RAD, b, b, a + RAD, b + RAD);
        }
    cordGeo.setIndex(idx);
  }
  const cords = new THREE.Mesh(cordGeo, s.silk);
  cords.frustumCulled = false;
  cords.receiveShadow = true;
  root.add(cords);
  // 抓在手里、指着的那根绳：同一段网格再描一遍，往外胀一圈，亮
  const hotGeo = new THREE.BufferGeometry();
  for (const k of ['position', 'normal']) hotGeo.setAttribute(k, cordGeo.attributes[k]);
  hotGeo.setIndex(cordGeo.index);
  const hotMat = new THREE.ShaderMaterial({
    uniforms: { k: { value: 0 } },
    vertexShader: 'varying float vF; void main(){ vec4 mv = modelViewMatrix * vec4(position + normal * 0.03, 1.0); vF = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform float k; varying float vF; void main(){ gl_FragColor = vec4(mix(vec3(1.0, 0.34, 0.1), vec3(1.0, 0.72, 0.36), vF) * k * (0.25 + 0.75 * vF * vF), 1.0); }',
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const hot = new THREE.Mesh(hotGeo, hotMat);
  hot.frustumCulled = hot.visible = false;
  hot.renderOrder = 5;
  root.add(hot);
  let hotTo = 0;
  // 绳头：一只结、一小把穗子
  const knots = (() => {
    const p = new Pile();
    p.ball(s.silk, 0.062, [0, 0, 0], [1, 1.15, 1]);
    p.hoop(mats.gold, 0.05, 0.014, [0, -0.06, 0], 'y', 14, 6);
    p.turned(s.silk, [[0, -0.36], [0.066, -0.35], [0.058, -0.2], [0.04, -0.08], [0, -0.07]], [0, 0, 0], 'y', 12);
    return instancedFrom(p, ROWS, root);
  })();

  // =====================================================================
  //  动
  // =====================================================================
  let hooks: Hooks = HOOKS_START;
  const lift = new Array(ROWS).fill(0);
  /** 手压着的那一份 */
  const hand = new Array(ROWS).fill(0);
  /** 杆眼下抬着几成、落下来的速度 */
  const lv = Array.from({ length: ROWS }, () => ({ y: 0, v: 0, kick: 0 }));
  interface Arm {
    a: number;
    v: number;
    mode: 'rest' | 'hand' | 'fall';
    t: number;
    from: number;
    part: number;
    side: number;
    hand: boolean;
    far: number;
  }
  const arm: Arm[] = Array.from({ length: ROWS }, () => ({ a: 0, v: 0, mode: 'rest', t: 0, from: 0, part: 0, side: 0, hand: false, far: 1 }));
  const shiver = new Array(ROWS).fill(0);
  let held: { hook: number; at: THREE.Vector3 } | null = null;
  /** 每根绳的结现在在哪；刚换了钩的，从哪儿过来、走了几成 */
  const knotAt = Array.from({ length: ROWS }, () => new THREE.Vector3());
  const moveFrom: ({ from: THREE.Vector3; k: number } | null)[] = Array(ROWS).fill(null);
  const tugT = new Array(ROWS).fill(0);
  let still = 0;
  let clock = 0;
  // 钩上的一圈亮：能挂的那只、顶死的那只
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffc46a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 8, 36), ringMat);
  ring.renderOrder = 9;
  ring.visible = false;
  root.add(ring);
  let marked = -1;

  const M = new THREE.Matrix4();
  const L = new THREE.Matrix4();
  const Q = new THREE.Matrix4();
  const E = new THREE.Euler();
  const one = new THREE.Vector3(1, 1, 1);
  const q = new THREE.Quaternion();
  const v0 = new THREE.Vector3();
  const set = (list: THREE.InstancedMesh[], i: number, m: THREE.Matrix4) => {
    for (const x of list) x.setMatrixAt(i, m);
  };
  const base = LEVER.map((d) => new THREE.Matrix4().makeRotationY(((d + 90) * Math.PI) / 180).setPosition(polar(d, YOKE_R, LEVER_Y)));
  const tails = LEVER.map((_, k) => tail(k));
  const eyes = arms.map(() => new THREE.Vector3());

  const pads = LEVER.map((_, k) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.4, 1.2).translate(0, 0.36, 0), padMat()); // 往上多伸一截：前头的铜管挡不住它
    m.position.copy(tails[k]);
    root.add(m);
    return m;
  });

  const pad = (g: THREE.BufferGeometry, to: THREE.Object3D) => {
    const m = new THREE.Mesh(g, padMat());
    to.add(m);
    return m;
  };
  // 绳身：几截单位长的方条，跟着绳弯着摆。靠槌的那几截另算：它后头就是钟
  const HIT = 4;
  const strip = (n: number) => LEVER.map(() => {
    const g = new THREE.Group();
    for (let i = 0; i < n; i++) pad(new THREE.BoxGeometry(0.62, 1, 0.62), g);
    root.add(g);
    return g;
  });
  const LOW_N = 3;
  const cordHits = strip(LOW_N);
  const cordTops = strip(SEG / HIT - LOW_N);
  // 杆：从里头那端到杆头跟前（杆头归绳），连着垂下去的指头
  const leverHits = LEVER.map((_, k) => {
    const g = new THREE.Group();
    base[k].decompose(g.position, g.quaternion, g.scale);
    const drop = LEVER_Y - rowY(k);
    pad(new THREE.BoxGeometry(inner + 0.95, 0.42, 0.42).translate((0.65 - 0.3 - inner) / 2, 0, 0), g);
    pad(new THREE.BoxGeometry(0.4, drop, 0.4).translate(-inner, -drop / 2, 0), g);
    root.add(g);
    return g;
  });
  // 槌：上头一根细杆，底下槌头那一截宽一些
  const malletHits = arms.map(({ hinge, len }) => {
    const g = new THREE.Group();
    g.position.copy(hinge);
    pad(new THREE.BoxGeometry(0.26, len - 0.9, 0.3).translate(0, -(len - 0.9) / 2, 0.05), g);
    pad(new THREE.BoxGeometry(0.5, 1.2, 0.6).translate(0, -len + 0.35, 0.05), g);
    root.add(g);
    return g;
  });
  const lo0 = new THREE.Vector3(0, 1, 0);

  const api: Gan = {
    root,
    lift,
    pads,
    cordHits,
    cordTops,
    leverHits,
    malletHits,
    socket,
    wide: 1,
    armed: () => true,
    onHit: () => {},
    onMiss: () => {},
    hookAt: (k) => root.localToWorld(tails[k].clone()),
    setHooks(h) {
      h.forEach((c) => {
        if (still > 0 || clock > 0) moveFrom[c] = { from: knotAt[c].clone(), k: 0 };
      });
      hooks = h;
      still = 0;
    },
    mark(k) {
      if (k >= 0) ring.position.copy(tails[k]).add(new THREE.Vector3(0, -0.02, 0));
      marked = k;
      still = 0;
    },
    glow(k, v = 1) {
      hotTo = k < 0 ? 0 : v;
      if (k >= 0) hotGeo.setDrawRange(k * SEG * RAD * 6, SEG * RAD * 6);
    },
    bounce(k, part = 0) {
      Object.assign(arm[k], { mode: 'rest', a: 0, v: 2.2, part, side: arms[k].side[part] ?? 0 });
      still = 0;
    },
    tug(k) {
      tugT[k] = 0.26;
      still = 0;
    },
    hold(hook, at) {
      if (!at && held) moveFrom[hooks[held.hook]] = { from: knotAt[hooks[held.hook]].clone(), k: 0 };
      held = at ? { hook, at: root.worldToLocal(at.clone()) } : null;
      still = 0;
    },
    twang(cord, amp = 1) {
      shiver[cord] = amp;
      still = 0;
    },
    press(k, v) {
      hand[k] = v;
      still = 0;
    },
    drop(k, byHand = false) {
      lv[k].kick = 1;
      const c = hooks[k];
      const a = arm[c];
      if (a.mode === 'fall') return;
      Object.assign(a, { mode: 'fall', t: 0, from: Math.max(a.a, COCK * 0.55 * api.wide), part: 0, hand: byHand });
      still = 0;
    },
    raise(k, part = 0, far = 1) {
      Object.assign(arm[k], { mode: 'hand', part, far });
      still = 0;
    },
    tap(k, part = 0) {
      const a = arm[k];
      Object.assign(a, { mode: 'fall', t: 0, from: Math.max(a.a, COCK * 0.7), part, hand: true });
      still = 0;
    },
    update(dt) {
      clock += dt;
      let moving = !!held || marked >= 0;
      hotMat.uniforms.k.value += (hotTo - hotMat.uniforms.k.value) * Math.min(1, dt * 14);
      hot.visible = hotMat.uniforms.k.value > 0.01;
      ringMat.opacity += ((marked >= 0 ? 0.6 + 0.3 * Math.sin(clock * 9) : 0) - ringMat.opacity) * Math.min(1, dt * 12);
      ring.visible = ringMat.opacity > 0.01;
      if (ring.visible) moving = true;
      for (const m of moveFrom) if (m) moving = true;
      // ---- 杆：被顶着就跟着钉子走；钉子一过，五十毫秒落到底，磕一下
      for (let k = 0; k < ROWS; k++) {
        const b = lv[k];
        const up = Math.max(lift[k], hand[k]);
        if (up > b.y - 1e-4 && up > 0) {
          b.y = up;
          b.v = 0;
        } else if (b.y > 0 || b.v) {
          b.v -= 520 * dt;
          b.y += b.v * dt;
          if (b.y <= up) {
            b.y = up;
            b.v = b.v < -4 ? -b.v * 0.22 : 0;
          }
        }
        b.kick = Math.max(0, b.kick - dt * 4.5);
        if (b.y > 1e-3 || b.kick) moving = true;
      }
      // ---- 槌
      const pull = new Array(ROWS).fill(0);
      for (let k = 0; k < ROWS; k++) pull[hooks[k]] = lv[k].y;
      for (let c = 0; c < ROWS; c++) {
        const a = arm[c];
        tugT[c] = Math.max(0, tugT[c] - dt);
        const cock = Math.max(pull[c], tugT[c] > 0 ? Math.sin((1 - tugT[c] / 0.26) * Math.PI) * 0.8 : 0) * COCK * api.wide;
        if (a.mode === 'fall') {
          a.t += dt;
          const w = Math.min(1, a.t / FALL);
          a.a = a.from - (a.from + REST) * w * w;
          a.side += ((a.part ? arms[c].side[a.part] : 0) - a.side) * Math.min(1, dt * 40);
          if (w >= 1) {
            a.side = a.part ? arms[c].side[a.part] : 0;
            a.mode = 'rest';
            // 弹回来
            a.v = api.armed(c) ? 1.5 + a.from * 4 : -1.1;
            if (api.armed(c)) api.onHit(c, a.part, a.hand);
            else api.onMiss(c, a.hand);
          }
        } else if (a.mode === 'hand') {
          a.a += (COCK * 0.95 * a.far - a.a) * (1 - Math.exp(-dt * 26));
          a.side += ((a.part ? arms[c].side[a.part] : 0) - a.side) * (1 - Math.exp(-dt * 20));
        } else {
          // 吊着的一根杆，自己晃着停下来；有绳拽着就跟着绳
          if (cock > a.a) {
            a.a = cock;
            a.v = 0;
          } else {
            a.v += (-52 * a.a - 6.5 * a.v) * dt;
            a.a = Math.max(cock, a.a + a.v * dt);
            if (a.a < -REST && api.armed(c)) {
              a.a = -REST;
              a.v = Math.abs(a.v) * 0.2;
            }
          }
          a.side += -a.side * (1 - Math.exp(-dt * 5));
        }
        if (Math.abs(a.a) > 5e-4 || Math.abs(a.v) > 5e-3 || Math.abs(a.side) > 1e-3 || a.mode !== 'rest') moving = true;
      }
      for (let c = 0; c < ROWS; c++) {
        shiver[c] = Math.max(0, shiver[c] - dt * 1.5);
        if (shiver[c]) moving = true;
      }
      still = moving ? 0 : still + 1;
      if (still > 2) return;

      // ---- 摆出来
      for (let k = 0; k < ROWS; k++) {
        const t = lv[k].y * LIFT_ANG;
        L.copy(base[k]).multiply(Q.makeRotationZ(-t));
        set(lever, k, L);
        const drop = rowY(k) - LEVER_Y;
        const bend = (0.13 * lv[k].kick) / -drop;
        // 指头始终垂着：把杆的倾角退掉
        M.copy(L).multiply(Q.makeTranslation(-inner, -0.05, 0)).multiply(Q.makeRotationZ(t + bend));
        set(finger, k, L.copy(M).scale(v0.set(1, -drop - 0.05, 1)));
        set(foot, k, M.multiply(Q.makeTranslation(0, drop + 0.05, 0)));
        tails[k].set(outer + 0.02, -0.2, 0).applyMatrix4(M.copy(base[k]).multiply(Q.makeRotationZ(-t)));
        pads[k].position.copy(tails[k]);
      }
      for (let c = 0; c < ROWS; c++) {
        const { hinge, len } = arms[c];
        const a = arm[c];
        const out = api.wide > 1 ? (c % 2 ? -0.6 : 0.6) * Math.max(0, a.a) : 0;
        q.setFromEuler(E.set(-a.a + (a.part && a.mode !== 'rest' ? arms[c].deep[a.part] * Math.min(1, Math.abs(a.side) * 6) : 0), 0, a.side + out));
        M.compose(hinge, q, one);
        set(armFit, c, M);
        const up = len - MALLET_L;
        set(armRod, c, L.copy(M).scale(v0.set(1, up, 1)));
        L.copy(M).multiply(Q.makeTranslation(0, -up, 0));
        set(sock, c, L);
        if (c === MUTE) {
          socket.matrix.copy(L);
          socket.matrixWorldNeedsUpdate = true;
          set(mallet, c, L.makeScale(0, 0, 0));
        } else set(mallet, c, L);
        eyes[c].set(0, -CORD_AT, 0.15).applyMatrix4(M);
      }
      // ---- 绳：直的一根线；错的那几根松着、往一处绞
      const bad = crossed(hooks);
      const knot = new THREE.Vector3();
      for (const k of bad) knot.add(tails[k]).add(eyes[hooks[k]]);
      if (bad.length) knot.divideScalar(bad.length * 2);
      const pts = Array.from({ length: SEG + 1 }, () => new THREE.Vector3());
      const tan = new THREE.Vector3();
      const nx = new THREE.Vector3();
      const ny = new THREE.Vector3();
      for (let k = 0; k < ROWS; k++) {
        const c = hooks[k];
        const lo = knotAt[c];
        const mv = moveFrom[c];
        // 抓的是绳身：绳头赶到手边来，不是一下跳过来
        if (held && held.hook === k) lo.lerp(held.at, 1 - Math.exp(-dt * 26));
        else if (mv) {
          mv.k = Math.min(1, mv.k + dt / 0.32);
          const e = 1 - (1 - mv.k) ** 3;
          lo.lerpVectors(mv.from, tails[k], e);
          lo.y -= 0.7 * Math.sin(e * Math.PI) * (mv.from.distanceTo(tails[k]) > 1 ? 1 : 0.1);
          if (mv.k >= 1) moveFrom[c] = null;
        } else lo.copy(tails[k]);
        const hi = eyes[c];
        const off = bad.includes(k);
        const tight = off ? Math.min(1, lv[k].y * 2.4) : 1;
        const sw = shiver[c] * 0.05 * Math.sin(clock * 74);
        for (let i = 0; i <= SEG; i++) {
          const w = i / SEG;
          const p = pts[i].lerpVectors(lo, hi, w);
          const belly = 4 * w * (1 - w);
          if (off) {
            // 往绞着的那一处靠，松松地垂一点；被钉子顶着的时候绷紧
            const loose = 1 - 0.75 * tight;
            p.x += (knot.x - p.x) * 0.32 * belly * belly;
            p.z += (knot.z - p.z) * 0.2 * belly * belly + 0.34 * belly * loose;
            p.y -= 0.42 * belly * loose;
            p.x += Math.sin(w * 9 + c * 2.1) * 0.05 * belly;
          }
          p.x += sw * belly;
        }
        const o = k * (SEG + 1) * RAD;
        for (let i = 0; i <= SEG; i++) {
          tan.subVectors(pts[Math.min(SEG, i + 1)], pts[Math.max(0, i - 1)]).normalize();
          nx.set(1, 0, 0).addScaledVector(tan, -tan.x).normalize();
          ny.crossVectors(tan, nx);
          for (let j = 0; j < RAD; j++) {
            const an = (j / RAD) * Math.PI * 2;
            const [co, si] = [Math.cos(an), Math.sin(an)];
            const x = (o + i * RAD + j) * 3;
            for (const [e, axis] of [[0, 'x'], [1, 'y'], [2, 'z']] as const) {
              nor[x + e] = nx[axis] * co + ny[axis] * si;
              pos[x + e] = pts[i][axis] + nor[x + e] * CORD_R;
            }
          }
        }
        M.makeTranslation(lo.x, lo.y, lo.z);
        set(knots, k, M);
        [...cordHits[k].children, ...cordTops[k].children].forEach((h, i) => {
          const [a, b] = [pts[i * HIT], pts[(i + 1) * HIT]];
          tan.subVectors(b, a);
          h.position.copy(a).addScaledVector(tan, 0.5);
          h.scale.y = tan.length();
          h.quaternion.setFromUnitVectors(lo0, tan.normalize());
        });
      }
      cordGeo.attributes.position.needsUpdate = true;
      cordGeo.attributes.normal.needsUpdate = true;
      for (const l of [lever, finger, foot, armFit, armRod, sock, mallet, knots]) for (const x of l) x.instanceMatrix.needsUpdate = true;
    },
  };
  api.update(0);
  return api;
}
