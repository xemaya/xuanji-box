import * as THREE from 'three';
import { JADE_NUBS, JADE_RI, JADE_RO, JADE_SPAN, NUB_R } from './jade';
import { box, disc, gearGeometry, lathe, shadowed, type Mats } from './mats';

export interface ItemDef {
  id: string;
  name: string;
  desc: string;
  /** 笺：点了直接读，不拿在手上 */
  note?: { title: string; body: string; sign?: string };
  build(m: Mats): THREE.Object3D;
}

function paperSheet(m: Mats): THREE.Object3D {
  const g = new THREE.Group();
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.9, 8, 1), m.paper);
  // 一点纸的弧度
  const pos = sheet.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin((pos.getX(i) / 0.62 + 0.5) * Math.PI) * 0.03);
  sheet.geometry.computeVertexNormals();
  g.add(sheet);
  const lines = new THREE.MeshBasicMaterial({ color: 0x2a1c12, transparent: true, opacity: 0.75 });
  for (let i = 0; i < 6; i++) {
    const l = new THREE.Mesh(new THREE.PlaneGeometry(0.012, 0.5 + ((i * 37) % 20) / 100), lines);
    l.position.set(0.22 - i * 0.088, 0.1 - ((i * 13) % 10) / 100, 0.035);
    g.add(l);
  }
  return shadowed(g);
}

/** 星钥：齿高可调。teeth 组挂在 userData 上给察看层和钥孔用 */
export function buildKey(m: Mats, heights: number[]): THREE.Object3D {
  const g = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.74, 16), m.bronze);
  shaft.rotation.z = Math.PI / 2;
  shaft.position.x = 0.05;
  g.add(shaft);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.06, 16), m.bronze);
  tip.rotation.z = -Math.PI / 2;
  tip.position.x = 0.45;
  g.add(tip);
  // 钥柄：环 + 星
  const bow = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.035, 12, 32), m.bronze);
  bow.position.x = -0.44;
  g.add(bow);
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.06), m.gold);
  star.position.x = -0.44;
  star.scale.set(1, 1, 0.5);
  g.add(star);
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 16), m.gold);
  collar.rotation.z = Math.PI / 2;
  collar.position.x = -0.27;
  g.add(collar);
  // 四枚齿，沿 -Y 伸出
  const teeth: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const t = box(0.07, 0.3, 0.035, m.gold, 0.008);
    t.position.x = 0.08 + i * 0.095;
    t.userData.tooth = i;
    teeth.push(t);
    g.add(t);
  }
  g.userData.teeth = teeth;
  setKeyTeeth(g, heights);
  return shadowed(g);
}

export const toothLen = (level: number) => 0.1 + level * 0.045;

export function setKeyTeeth(key: THREE.Object3D, heights: number[]): void {
  const teeth = key.userData.teeth as THREE.Mesh[];
  teeth.forEach((t, i) => {
    // 齿是一根 0.3 长的条，露出多少由档位决定
    const len = toothLen(heights[i]);
    t.scale.y = len / 0.3;
    t.position.y = -len / 2;
  });
}

/** 璧面按位置取 UV，对上 jade.ts 里的整张贴图 */
function jadeUV(g: THREE.BufferGeometry): void {
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  for (let k = 0; k < p.count; k++) uv.setXY(k, p.getX(k) / JADE_SPAN + 0.5, p.getY(k) / JADE_SPAN + 0.5);
}

const JADE_T = 0.05;
const JADE_BEVEL = 0.012;

/** 谷纹的乳丁：正反两面各一层，实例化 */
function jadeNubs(m: Mats, keep: (x: number, y: number) => boolean): THREE.InstancedMesh {
  const geo = new THREE.SphereGeometry(NUB_R, 12, 8);
  // 乳丁的 UV 全压到贴图正中那块素色上，免得每粒都糊上一整张图
  const uv = geo.attributes.uv;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, 0.5, 0.5);
  const nubs = JADE_NUBS.filter((n) => keep(n.x, n.y));
  const inst = new THREE.InstancedMesh(geo, m.jade, nubs.length * 2);
  const mat = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3(1, 1, 0.55);
  const z = JADE_T / 2 + JADE_BEVEL - 0.001;
  nubs.forEach((n, i) => {
    inst.setMatrixAt(i * 2, mat.compose(new THREE.Vector3(n.x, n.y, z), q, sc));
    inst.setMatrixAt(i * 2 + 1, mat.compose(new THREE.Vector3(n.x, n.y, -z), q, sc));
  });
  inst.instanceMatrix.needsUpdate = true;
  return inst;
}

const JADE_EXTRUDE = { depth: JADE_T, bevelEnabled: true, bevelSize: JADE_BEVEL, bevelThickness: JADE_BEVEL, bevelSegments: 4, curveSegments: 72 };

export function buildJadeHalf(m: Mats, side: 1 | -1): THREE.Object3D {
  const s = new THREE.Shape();
  const ro = JADE_RO;
  const ri = JADE_RI;
  const hp = Math.PI / 2;
  // 半璧。断口是一条参差的折线；下断口取上断口的中心对称，
  // 这样另一半（本形转 180°）恰好能咬进来。
  const eo = 0.075;
  const ei = 0.16;
  const mid: [number, number][] = [
    [-0.035, 0.3],
    [0.04, 0.22],
  ];
  s.moveTo(Math.cos(hp - eo) * ro, Math.sin(hp - eo) * ro);
  s.absarc(0, 0, ro, hp - eo, -hp - eo, true);
  for (const [x, y] of mid) s.lineTo(-x, -y);
  s.absarc(0, 0, ri, -hp + ei, hp + ei, false);
  for (const [x, y] of [...mid].reverse()) s.lineTo(x, y);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, JADE_EXTRUDE);
  g.translate(0, 0, -JADE_T / 2);
  if (side === -1) g.rotateZ(Math.PI);
  jadeUV(g);
  const grp = new THREE.Group();
  grp.add(new THREE.Mesh(g, m.jade));
  // 断口附近的乳丁不要，免得悬在缺口外
  grp.add(jadeNubs(m, (x) => x * side > 0.062));
  return shadowed(grp);
}

export function buildJadeDisc(m: Mats): THREE.Object3D {
  const grp = new THREE.Group();
  const s = new THREE.Shape();
  s.absarc(0, 0, JADE_RO, 0, Math.PI * 2, false);
  const h = new THREE.Path();
  h.absarc(0, 0, JADE_RI, 0, Math.PI * 2, true);
  s.holes.push(h);
  const g = new THREE.ExtrudeGeometry(s, JADE_EXTRUDE);
  g.translate(0, 0, -JADE_T / 2);
  jadeUV(g);
  grp.add(new THREE.Mesh(g, m.jade));
  grp.add(jadeNubs(m, () => true));
  return shadowed(grp);
}

export function buildCrank(m: Mats): THREE.Object3D {
  const g = new THREE.Group();
  const shaft = box(0.09, 0.09, 0.3, m.bronze, 0.01);
  shaft.position.z = -0.1;
  g.add(shaft);
  const hub = disc(0.09, 0.07, m.bronze, 24);
  hub.position.z = 0.06;
  g.add(hub);
  const arm = box(0.42, 0.075, 0.045, m.bronze, 0.015);
  arm.position.set(0.19, 0, 0.07);
  g.add(arm);
  const grip = lathe(
    [
      [0.0, 0],
      [0.045, 0],
      [0.05, 0.08],
      [0.035, 0.2],
      [0.05, 0.26],
      [0.0, 0.28],
    ],
    m.woodDark,
    20,
  );
  grip.position.set(0.37, 0, 0.09);
  g.add(grip);
  return shadowed(g);
}

export function buildLens(m: Mats): THREE.Object3D {
  const g = new THREE.Group();
  const rim = lathe(
    [
      [0.0, -0.02],
      [0.4, -0.02],
      [0.43, 0.0],
      [0.43, 0.035],
      [0.39, 0.05],
      [0.37, 0.03],
      [0.0, 0.03],
    ],
    m.bronze,
  );
  g.add(rim);
  // 镜面：极光洁的白铜
  const face = disc(
    0.38,
    0.004,
    new THREE.MeshStandardMaterial({ color: 0xdfe9ea, metalness: 1, roughness: 0.04 }),
  );
  face.position.z = 0.034;
  g.add(face);
  // 镜背：钮 + 连弧纹
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.07, 20, 14), m.gold);
  knob.position.z = -0.03;
  knob.scale.z = 0.7;
  g.add(knob);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.012, 8, 20, Math.PI), m.gold);
    arc.position.set(Math.cos(a) * 0.22, Math.sin(a) * 0.22, -0.022);
    arc.rotation.z = a - Math.PI / 2;
    g.add(arc);
  }
  return shadowed(g);
}

export const ITEMS: Record<string, ItemDef> = {
  letter: {
    id: 'letter',
    name: '师父的信',
    desc: '压在镇纸下的一封信。',
    note: {
      title: '吾徒亲启',
      body: `为师一生所学，尽藏此匣。
匣有四面，各镇一象；
四象归位，璇玑自开。
世人只见其表，不见其里。
夜观北{斗}，方知寒暑流{转}；
仰察列{星}，始觉岁月推{移}。
汝得此匣，当以镜照之——
目之所见未必真，
镜之所映未必虚。`,
      sign: '璇玑老人 绝笔',
    },
    build: paperSheet,
  },
  note2: {
    id: 'note2',
    name: '屉中短笺',
    desc: '与铜镜放在一处的短笺。',
    note: {
      title: '镜铭',
      body: `此镜名曰「透光」，汉时旧物。
迎光视之，背纹尽透于壁。
持以观匣，隐者自现。
凡字迹、暗纹、锁中机括，
皆不能遁。`,
      sign: '镜在人在',
    },
    build: paperSheet,
  },
  note3: {
    id: 'note3',
    name: '朱雀笺',
    desc: '朱雀龛中的最后一张笺。',
    note: {
      title: '璇玑',
      body: `四象既明，三环可转。
以镜观天，连星成斗；
斗口所指，北辰居中。
双珏合璧，置于天心，
则为师平生所见，尽付于汝。`,
      sign: '勿念',
    },
    build: paperSheet,
  },
  lens: {
    id: 'lens',
    name: '透光镜',
    desc: '一面掌心大的铜镜。镜面寒光凛凛，对着光看，仿佛能看穿什么。按右下角的镜钮或空格键举起它。',
    build: buildLens,
  },
  crank: {
    id: 'crank',
    name: '铜曲柄',
    desc: '一支方榫曲柄，榫头磨得发亮。应当有一个方孔在等它。',
    build: buildCrank,
  },
  gear: {
    id: 'gear',
    name: '小齿轮',
    desc: '十齿的小铜轮。轮系里少了它，力就传不过去。',
    build: (m) => {
      const mesh = new THREE.Mesh(gearGeometry(10, 0.2, 0.07), m.gold);
      mesh.scale.setScalar(1.7);
      return shadowed(mesh);
    },
  },
  key: {
    id: 'key',
    name: '星钥',
    desc: '钥身有四枚活齿，可以逐一拨动，改变齿的长短。齿形要与锁中机括相合才转得动。',
    build: (m) => buildKey(m, [0, 0, 0, 0]),
  },
  jadeA: {
    id: 'jadeA',
    name: '玉珏·左',
    desc: '半块青玉，断口参差。似乎还有另一半。',
    build: (m) => buildJadeHalf(m, 1),
  },
  jadeB: {
    id: 'jadeB',
    name: '玉珏·右',
    desc: '半块青玉，断口参差。似乎还有另一半。',
    build: (m) => buildJadeHalf(m, -1),
  },
  jade: {
    id: 'jade',
    name: '玉璧',
    desc: '双珏相合，严丝合缝。璧心一孔，隐隐透着光。',
    build: buildJadeDisc,
  },
};
