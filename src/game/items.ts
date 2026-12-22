import * as THREE from 'three';
import { JADE_NUBS, JADE_RI, JADE_RO, JADE_SPAN, NUB_R } from './jade';
import { box, canvasTex, disc, FONT_SEAL, gearGeometry, lathe, shadowed, type Mats } from './mats';
import { TILE_POOL, XIAOXI_NAME } from './level3/logic';
import { jadeL2 } from './level2/tex2';
import { ITEMS5 } from './level5/items5';
import { ITEMS6 } from './level6/items6';
import { ITEMS7 } from './level7/items7';
import { polishedBronze, smallGear } from './level4/car4';

export interface ItemDef {
  id: string;
  name: string;
  desc: string;
  /** 笺：点了直接读，不拿在手上 */
  note?: { title: string; body: string; sign?: string };
  build(m: Mats): THREE.Object3D;
  /** 检视时：scale 在「整件装进画面中间那个圆」之外再放大几倍（细长、上下有坠饰的东西，按外接圆量会显得小）；dim 背景压暗多少（默认 0.8） */
  examine?: { scale?: number; dim?: number };
}

function paperSheet(m: Mats, lines = true): THREE.Object3D {
  const g = new THREE.Group();
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.9, 8, 1), m.paper);
  // 一点纸的弧度
  const pos = sheet.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin((pos.getX(i) / 0.62 + 0.5) * Math.PI) * 0.03);
  sheet.geometry.computeVertexNormals();
  g.add(sheet);
  const lineMat = new THREE.MeshBasicMaterial({ color: 0x2a1c12, transparent: true, opacity: 0.75 });
  for (let i = 0; i < (lines ? 6 : 0); i++) {
    const l = new THREE.Mesh(new THREE.PlaneGeometry(0.012, 0.5 + ((i * 37) % 20) / 100), lineMat);
    l.position.set(0.22 - i * 0.088, 0.1 - ((i * 13) % 10) / 100, 0.035);
    g.add(l);
  }
  return shadowed(g);
}

/** 写了字的纸：竖排、自右向左，淡朱界栏。抽屉里一眼看得出是一页簿子，不是一张白纸 */
function textSheet(m: Mats, body: string): THREE.Object3D {
  const g = paperSheet(m, false);
  const c = document.createElement('canvas');
  c.width = 620;
  c.height = 900;
  const x = c.getContext('2d')!;
  const cols = body.split('\n').map((l) => [...l.replace(/[，。「」、；：]/g, '')]);
  const colW = 62;
  const x0 = c.width - 70;
  x.strokeStyle = 'rgba(150,52,32,0.55)';
  x.lineWidth = 2;
  x.strokeRect(36, 50, c.width - 72, c.height - 100);
  for (let i = 1; i < cols.length; i++) {
    x.beginPath();
    x.moveTo(x0 + colW / 2 - i * colW, 50);
    x.lineTo(x0 + colW / 2 - i * colW, c.height - 50);
    x.stroke();
  }
  x.fillStyle = 'rgba(34,22,14,0.9)';
  x.font = `44px ${FONT_SEAL}`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  cols.forEach((col, i) => col.forEach((ch, k) => x.fillText(ch, x0 - i * colW, 92 + k * 58)));
  const sheet = g.children[0] as THREE.Mesh;
  const ink = new THREE.Mesh(sheet.geometry, new THREE.MeshStandardMaterial({ map: canvasTex(c), transparent: true, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false }));
  g.add(ink);
  return g;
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

// ---------- 第二关的物件 ----------

/** 璇玑：匣顶升起的那座小仪——三重铜环，环心一枚玉璧 */
export function buildXuanji(m: Mats): THREE.Object3D {
  const g = new THREE.Group();
  const ring = (r: number, w: number, mat: THREE.Material, rx: number, ry: number) => {
    const s = new THREE.Shape();
    s.absarc(0, 0, r + w / 2, 0, Math.PI * 2, false);
    const h = new THREE.Path();
    h.absarc(0, 0, r - w / 2, 0, Math.PI * 2, true);
    s.holes.push(h);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 1, curveSegments: 64 });
    geo.translate(0, 0, -0.015);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.set(rx, ry, 0);
    g.add(mesh);
  };
  ring(0.62, 0.06, m.bronze, 0, 0);
  ring(0.55, 0.05, m.bronze, 0, Math.PI / 2);
  ring(0.48, 0.045, m.gold, Math.PI / 2, 0);
  const jade = buildJadeDisc(m);
  jade.scale.setScalar(0.92);
  jade.rotation.y = 0.5;
  g.add(jade);
  return shadowed(g);
}

/** 壶嘴尖在模型里的位置（倒水时水柱从这里落下去） */
export const EWER_TIP = new THREE.Vector3(0.66, 0.84, 0);
/** 水壶：鼓腹细颈的铜执壶，嘴朝 +X、柄在 -X。一眼看得出是盛水、倒水用的 */
export function buildEwer(m: Mats): THREE.Object3D {
  const g = new THREE.Group();
  const body = lathe(
    [
      [0, 0],
      [0.2, 0],
      [0.235, 0.025],
      [0.2, 0.06],
      [0.29, 0.19],
      [0.355, 0.36],
      [0.335, 0.54],
      [0.21, 0.7],
      [0.105, 0.79],
      [0.085, 0.9],
      [0.115, 0.99],
      [0.135, 1.01],
      [0.1, 1.01],
      [0.07, 0.92],
      [0, 0.92],
    ],
    m.bronze,
    40,
  );
  body.rotation.x = -Math.PI / 2;
  g.add(body);
  const band = (r: number, y: number, t = 0.014) => {
    const b = new THREE.Mesh(new THREE.TorusGeometry(r, t, 8, 48), m.gold);
    b.rotation.x = Math.PI / 2;
    b.position.y = y;
    g.add(b);
  };
  band(0.358, 0.36, 0.016);
  band(0.345, 0.47);
  band(0.108, 0.79);
  band(0.136, 1.01, 0.012);
  // 盖与钮
  const lid = new THREE.Mesh(new THREE.SphereGeometry(0.1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), m.bronzeDark);
  lid.scale.y = 0.45;
  lid.position.y = 1.0;
  g.add(lid);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 10), m.gold);
  knob.position.y = 1.06;
  g.add(knob);
  // 长嘴：从腹侧弯上去
  const spout = new THREE.Mesh(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([new THREE.Vector3(0.29, 0.3, 0), new THREE.Vector3(0.45, 0.4, 0), new THREE.Vector3(0.55, 0.6, 0), EWER_TIP.clone()]),
      24,
      0.034,
      10,
    ),
    m.bronze,
  );
  g.add(spout);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.012, 8, 20), m.gold);
  lip.position.copy(EWER_TIP);
  lip.rotation.set(Math.PI / 2, 0, -0.42);
  g.add(lip);
  // 柄
  const handle = new THREE.Mesh(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([new THREE.Vector3(-0.1, 0.88, 0), new THREE.Vector3(-0.36, 0.9, 0), new THREE.Vector3(-0.52, 0.66, 0), new THREE.Vector3(-0.44, 0.4, 0), new THREE.Vector3(-0.32, 0.3, 0)]),
      28,
      0.026,
      8,
    ),
    m.gold,
  );
  g.add(handle);
  return shadowed(g);
}

/** 玉衡：八棱青玉管，两端包金；一侧的棱面上刻着字（要转过来才看得见） */
/**
 * 玉衡管身的刻字（不加标点，一行到底）。读给人听时用 YUHENG_READ。
 * 2026-12-20 用户定：把「子月配黄钟」这一步从玩家脑子里搬到器物上——刻字直接给出律名，
 * 玩家照字拨两环即可，不再需要知道十二律与十二月的对应（DESIGN 附录「2026-12-20 简化」）。
 */
export const YUHENG_TEXT = '昏斗杓在子律中黄钟是夜夜半';
export const YUHENG_READ = '昏，斗杓在子，律中黄钟；是夜夜半';
export function buildYuheng(m: Mats): THREE.Object3D {
  const g = new THREE.Group();
  const L = 1.7;
  const R = 0.125;
  // 奖励物要全场细节最高（ART）：谷纹青玉、两端錾花包金箍、目端联珠金盏
  const mat = jadeL2(m.jadeTube, [1, 3]);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(R, R, L, 8, 1, true), mat);
  barrel.rotation.z = Math.PI / 2;
  barrel.rotation.x = Math.PI / 8; // 让一个棱面正对 ±Z
  g.add(barrel);
  // 包金：旧金色、哑一点（亮金在端详灯下会泛成两团光）
  // 包金带一层旧：借铜贴图的麻点与锈当底，金色压在上面，不是一块干净的 CG 黄金（G3 美术复审）
  const gilt = m.gold.clone();
  gilt.map = m.bronze.map;
  gilt.bumpMap = m.bronze.map;
  gilt.bumpScale = 1.2;
  gilt.color = new THREE.Color(2.3, 1.85, 1.15);
  gilt.roughness = 0.38;
  for (const s of [-1, 1]) {
    // 箍：两道凸棱夹一圈联珠
    const ferrule = lathe(
      [
        [R * 1.04, 0],
        [R * 1.17, 0.008],
        [R * 1.19, 0.022],
        [R * 1.1, 0.03],
        [R * 1.1, 0.1],
        [R * 1.19, 0.108],
        [R * 1.17, 0.122],
        [R * 1.04, 0.13],
      ],
      gilt,
      40,
    );
    // lathe 的轴是 +Z：转到 ±X
    ferrule.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2;
    ferrule.position.x = s * (L / 2 - 0.135);
    g.add(ferrule);
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2;
      const bead = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 6), gilt);
      bead.position.set(s * (L / 2 - 0.07), Math.cos(a) * R * 1.12, Math.sin(a) * R * 1.12);
      g.add(bead);
    }
    // 管口一道细金线压住玉
    const lip = new THREE.Mesh(new THREE.TorusGeometry(R * 1.02, 0.008, 6, 32), gilt);
    lip.rotation.y = Math.PI / 2;
    lip.position.x = s * (L / 2 - 0.15);
    g.add(lip);
  }
  const cup = lathe(
    [
      [0.07, 0],
      [0.115, 0.012],
      [0.12, 0.026],
      [0.17, 0.05],
      [0.19, 0.075],
      [0.2, 0.088],
      [0.185, 0.096],
      [0.165, 0.086],
      [0.08, 0.035],
    ],
    gilt,
    36,
  );
  cup.rotation.y = -Math.PI / 2;
  cup.position.x = -L / 2;
  g.add(cup);
  const tail = lathe(
    [
      [0.06, 0],
      [0.125, 0.01],
      [0.13, 0.03],
      [0.11, 0.045],
      [0.06, 0.05],
    ],
    gilt,
    36,
  );
  tail.rotation.y = Math.PI / 2;
  tail.position.x = L / 2;
  g.add(tail);
  // 正面（+Z）棱面：一行错金星度刻，五度一长划——像量过天的尺
  {
    const tc = document.createElement('canvas');
    tc.width = 1024;
    tc.height = 64;
    const tx = tc.getContext('2d')!;
    tx.strokeStyle = '#fff';
    for (let i = 0; i <= 60; i++) {
      const x = 40 + (i * (tc.width - 80)) / 60;
      const long = i % 5 === 0;
      tx.lineWidth = long ? 4 : 2.5;
      tx.beginPath();
      tx.moveTo(x, 6);
      tx.lineTo(x, long ? 46 : 26);
      tx.stroke();
    }
    tx.lineWidth = 2;
    tx.beginPath();
    tx.moveTo(40, 6);
    tx.lineTo(tc.width - 40, 6);
    tx.stroke();
    const fw = 2 * R * Math.sin(Math.PI / 8);
    const ticks = new THREE.Mesh(
      new THREE.PlaneGeometry(L - 0.42, fw * 0.7),
      new THREE.MeshStandardMaterial({ map: canvasTex(tc), color: 0xe9c070, metalness: 0.8, roughness: 0.35, transparent: true, depthWrite: false }),
    );
    ticks.position.z = R * Math.cos(Math.PI / 8) + 0.002;
    g.add(ticks);
  }
  // 刻字：贴在背面（-Z）那个棱面上
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 96;
  const x = c.getContext('2d')!;
  x.font = `600 70px ${FONT_SEAL}`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillStyle = '#fff';
  const chars = [...YUHENG_TEXT];
  // 字数跟着刻字多少缩：加长到十四字之后，原来的 70px 会挤在一起
  const fs = Math.min(70, Math.round((c.width - 200) / Math.max(1, chars.length - 0.2)));
  x.font = `600 ${fs}px ${FONT_SEAL}`;
  chars.forEach((ch, i) => x.fillText(ch, 100 + (i * (c.width - 200)) / (chars.length - 1), 52));
  const face = 2 * R * Math.sin(Math.PI / 8);
  const ins = new THREE.Mesh(
    new THREE.PlaneGeometry(L - 0.42, face * 0.92),
    new THREE.MeshStandardMaterial({ map: canvasTex(c), color: 0xffe2a0, emissive: 0xffd27a, emissiveMap: canvasTex(c), emissiveIntensity: 0.75, metalness: 0.6, roughness: 0.4, transparent: true, depthWrite: false }),
  );
  ins.rotation.y = Math.PI;
  ins.position.z = -(R * Math.cos(Math.PI / 8) + 0.002);
  g.add(ins);
  return shadowed(g);
}

/** 漏箭上每一个时辰占的长度 */
export const SEG_STEP = 0.26;
export const SEG_W = 0.2;

/** 尺面的錾字：两缘的刻线 + 居中的时辰字。hours 自下而上，第一个字在 below 处 */
export function segmentCanvas(hours: string[], below: number, len: number): HTMLCanvasElement {
  const ppu = 640;
  const c = document.createElement('canvas');
  c.width = Math.round(SEG_W * ppu);
  c.height = Math.round(len * ppu);
  const g = c.getContext('2d')!;
  g.fillStyle = g.strokeStyle = '#fff';
  const Y = (y: number) => c.height - y * ppu;
  const tick = (y: number, w: number, lw: number) => {
    g.lineWidth = lw;
    for (const sx of [0, 1]) {
      g.beginPath();
      g.moveTo(sx ? c.width : 0, Y(y));
      g.lineTo(sx ? c.width - w * ppu : w * ppu, Y(y));
      g.stroke();
    }
  };
  g.font = `600 ${Math.round(0.135 * ppu)}px ${FONT_SEAL}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  hours.forEach((h, i) => {
    const y = below + i * SEG_STEP;
    tick(y, 0.028, 5);
    for (const d of [-0.5, -0.25, 0.25, 0.5]) {
      const yy = y + d * SEG_STEP;
      if (yy > 0.012 && yy < len - 0.012) tick(yy, Math.abs(d) === 0.5 ? 0.04 : 0.018, 3);
    }
    g.lineWidth = 3;
    g.lineJoin = 'round';
    g.strokeText(h, c.width / 2, Y(y) + 3);
    g.fillText(h, c.width / 2, Y(y) + 3);
  });
  return c;
}

/**
 * 漏箭的一截：扁铜尺，原点在尺底正中，往 +Y 长。正面（+Z）錾着时辰。
 * 錾字的材质挂在 userData.inlay 上（要它在暗处也认得出，就给一点自发光）。
 */
export function buildSegment(m: Mats, hours: string[], below: number, len: number, o: { glow?: number; color?: number; finial?: boolean } = {}): THREE.Group {
  const g = new THREE.Group();
  const T = 0.045;
  const bar = box(SEG_W, len, T, m.bronze, 0.008);
  bar.position.y = len / 2;
  g.add(bar);
  const map = canvasTex(segmentCanvas(hours, below, len));
  const col = o.color ?? 0xf0c874;
  const inl = new THREE.MeshStandardMaterial({ map, color: col, metalness: 1, roughness: 0.3, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, emissive: new THREE.Color(col), emissiveMap: map, emissiveIntensity: o.glow ?? 0 });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(SEG_W, len), inl);
  face.position.set(0, len / 2, T / 2 + 0.002);
  face.renderOrder = 2;
  g.add(face);
  g.userData.inlay = inl;
  // 两头的金箍
  for (const y of [0.012, len - 0.012]) {
    const band = box(SEG_W + 0.012, 0.022, T + 0.012, m.gold, 0.004);
    band.position.y = y;
    g.add(band);
  }
  if (o.finial) {
    // 箭首：一枚小日轮
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.02, 0.07, 10), m.gold);
    stem.position.y = len + 0.035;
    g.add(stem);
    const sun = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.022, 28), m.gold);
    sun.rotation.x = Math.PI / 2;
    sun.position.y = len + 0.13;
    g.add(sun);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const ray = box(0.016, 0.05, 0.014, m.gold);
      ray.position.set(Math.cos(a) * 0.105, len + 0.13 + Math.sin(a) * 0.105, 0);
      ray.rotation.z = a - Math.PI / 2;
      g.add(ray);
    }
  }
  return shadowed(g);
}

/** 物品栏里的那一截：横过来、放大些 */
function segmentItem(m: Mats, hours: string[], finial: boolean): THREE.Object3D {
  const len = SEG_STEP * 2;
  const s = buildSegment(m, hours, SEG_STEP / 2, len, { glow: 0.5, finial });
  s.position.y = -len / 2 - (finial ? 0.08 : 0);
  const g = new THREE.Group();
  g.add(s);
  g.scale.setScalar(1.55);
  return g;
}

/** 第四关记里鼓车缺的两只小轮（物品栏、察看用；放大到和别的物件差不多大） */
function gearItem(_m: Mats, n: 3 | 10): THREE.Object3D {
  // 和装到鼓车上的是同一只模型（铸铜、齿根锈、轮毂键槽）
  const g = smallGear(n, polishedBronze());
  g.scale.setScalar(4.2);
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
举镜观天，连星成斗。
外寻摇光，内循斗口，
两星一线，直指北辰。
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
    desc: '方榫磨得发亮，榫脚还沾着轮轴上的黑油。',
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
    name: '玉珏·右',
    desc: '半块青玉，断口参差。似乎还有另一半。',
    // side=1 画的是右半璧（缺口朝左）
    build: (m) => buildJadeHalf(m, 1),
  },
  jadeB: {
    id: 'jadeB',
    name: '玉珏·左',
    desc: '半块青玉，断口参差。似乎还有另一半。',
    build: (m) => buildJadeHalf(m, -1),
  },
  jade: {
    id: 'jade',
    name: '玉璧',
    desc: '双珏相合，严丝合缝。璧心一孔，隐隐透着光。',
    build: buildJadeDisc,
  },
  xuanji: {
    id: 'xuanji',
    name: '璇玑',
    desc: '匣顶升起的小仪：三重铜环，环心悬着那枚玉璧。古书管浑仪最里面能转的那一重叫「璇玑」。',
    build: buildXuanji,
  },
  ewer: {
    id: 'ewer',
    name: '水壶',
    desc: '一把细嘴的铜水壶，沉甸甸的，里面盛满了清水。嘴细，正好往窄处注水。',
    build: buildEwer,
  },
  yuheng: {
    id: 'yuheng',
    name: '玉衡',
    desc: '八棱青玉管，两端包金，中空，对着一头能从另一头望出去。管身有一面似乎刻着字——转过来看看。',
    build: buildYuheng,
  },
  page: {
    id: 'page',
    name: '观星簿残页',
    desc: '从一本簿子上撕下来的一页。',
    note: {
      title: '观星簿 · 残页',
      // 八行：竖持手机上正好一页放得下，不用横向拖
      // 2026-12-20 简化：不再给度数，改成给星名和次序（用户定：按次序点星就解开）
      body: `此仪不观今夜，观所定之时之天。
先正其极：北辰何在，问诸璇玑。
极在其不动处。
次定其时。两环既合，镜中有记。
而后游衡。太史公曰「杓携龙角」：
顺柄认大角，过之则角宿。
角宿之南，另有一颗，
诸图不载，唯镜中见。`,
      sign: '观星者 记',
    },
    build: (m) => textSheet(m, ITEMS.page.note!.body),
  },
  seg2: {
    id: 'seg2',
    name: '漏箭·中截',
    desc: '压过师父那封信的铜镇尺。月光底下，尺面浮出两个字——「子」「丑」，两头各有一道榫口。这是漏箭的一截。',
    build: (m) => segmentItem(m, ['子', '丑'], false),
  },
  seg3: {
    id: 'seg3',
    name: '漏箭·末截',
    desc: '从匣顶天心里升起来的一截铜尺，錾着「寅」「卯」，顶上顶着一枚小小的日轮。',
    build: (m) => segmentItem(m, ['寅', '卯'], true),
  },
  // ---- 第三关（水运）。G3 只有形：钞本、卦牌的端详（翻页、看牌）在 G4 做
  chaoben: {
    id: 'chaoben',
    name: '钞本',
    desc: '师父手抄的一册线装本。前半是历日，十二个月各记朔日和中气；后半是日录；末页抄着几句歌诀。',
    build: (m) => {
      const g = new THREE.Group();
      const cover = box(0.62, 0.1, 0.86, new THREE.MeshStandardMaterial({ color: 0x1e2a3a, roughness: 0.85 }), 0.01);
      g.add(cover);
      const pages = box(0.58, 0.085, 0.84, m.paper, 0.005);
      pages.position.x = 0.025;
      g.add(pages);
      const label = box(0.14, 0.004, 0.5, m.paper);
      label.position.set(-0.16, 0.052, -0.08);
      g.add(label);
      return shadowed(g);
    },
  },
  guapai: {
    id: 'guapai',
    name: '卦牌',
    desc: '十二块黄杨小牌，从天池池底取出来的，各刻一个重卦的全名。牌上只有名字。',
    build: () => {
      // 两排摊开的十二块黄杨牌：阴刻全名填石绿（只有名字，不画爻：L3 诚实条件 3），牌头穿孔系红绳。
      // 次序照池底散放的 TILE_POOL，不按长消
      const g = new THREE.Group();
      // 程序化黄杨木纹：细密、浅、带一点波
      const gc = document.createElement('canvas');
      gc.width = 128;
      gc.height = 512;
      const gx = gc.getContext('2d')!;
      const bg = gx.createLinearGradient(0, 0, 128, 0);
      bg.addColorStop(0, '#b98d4a');
      bg.addColorStop(0.5, '#c99d58');
      bg.addColorStop(1, '#b4884a');
      gx.fillStyle = bg;
      gx.fillRect(0, 0, 128, 512);
      for (let i = 0; i < 46; i++) {
        const x0 = (i / 46) * 140 - 6 + Math.sin(i * 7.3) * 3;
        gx.strokeStyle = `rgba(${80 + (i % 3) * 12},${46 + (i % 4) * 6},18,${0.22 + 0.16 * Math.abs(Math.sin(i * 2.1))})`;
        gx.lineWidth = 0.6 + Math.abs(Math.sin(i * 1.7)) * 1.4;
        gx.beginPath();
        for (let y = 0; y <= 512; y += 16) {
          const x = x0 + Math.sin(y / 70 + i) * 2.5 + Math.sin(y / 23 + i * 3) * 0.8;
          if (y) gx.lineTo(x, y);
          else gx.moveTo(x, y);
        }
        gx.stroke();
      }
      const grainTex = canvasTex(gc);
      const wood = new THREE.MeshStandardMaterial({ map: grainTex, color: new THREE.Color(0.44, 0.34, 0.23), roughness: 0.55 });
      const holeMat = new THREE.MeshStandardMaterial({ color: 0x1a0f06, roughness: 1 });
      const cordMat = new THREE.MeshStandardMaterial({ color: 0x8a1c14, roughness: 0.75 });
      const TW = 0.2, TH = 0.47; // 端详按包围盒对角线缩放：整组要矮一点，两排连绳头才让得出底下的说明字
      TILE_POOL.forEach((k, i) => {
        const piv = new THREE.Group();
        piv.position.set(((i % 6) - 2.5) * 0.25 + Math.sin(i * 4.1) * 0.012, (Math.floor(i / 6) ? -0.285 : 0.285) + Math.cos(i * 2.3) * 0.01, Math.sin(i * 1.3) * 0.01);
        piv.rotation.z = Math.sin(i * 3.7) * 0.05;
        piv.add(box(TW, TH, 0.028, wood, 0.014));
        // 牌头穿孔 + 红绳圈
        const hy = TH / 2 - 0.055;
        for (const sz of [1, -1]) {
          const hole = new THREE.Mesh(new THREE.CircleGeometry(0.017, 16), holeMat);
          hole.position.set(0, hy, sz * 0.0145);
          if (sz < 0) hole.rotation.y = Math.PI;
          piv.add(hole);
        }
        const loop = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.006, 6, 20).rotateY(Math.PI / 2), cordMat);
        loop.position.set(0, hy + 0.04, 0);
        piv.add(loop);
        // 阴刻填石绿：先刻出的暗边（左上），再填色
        const name = [...XIAOXI_NAME[k]];
        const c = document.createElement('canvas');
        c.width = 96;
        c.height = 96 * 4;
        const cg = c.getContext('2d')!;
        cg.font = `700 76px "Kaiti SC","STKaiti","KaiTi",serif`;
        cg.textAlign = 'center';
        cg.textBaseline = 'middle';
        const top = name.length === 3 ? 48 : 0;
        const draw = (dx: number, dy: number, col: string) => {
          cg.fillStyle = col;
          name.forEach((ch, j) => cg.fillText(ch, 48 + dx, top + 96 * (j + 0.5) + dy));
        };
        draw(-2.5, -2.5, '#1e0f04');
        draw(1.5, 1.5, '#d8b070');
        draw(0, 0, '#2a6a52');
        const ink = new THREE.Mesh(
          new THREE.PlaneGeometry(0.085, 0.34),
          new THREE.MeshStandardMaterial({ map: canvasTex(c), color: new THREE.Color(0.75, 0.75, 0.75), roughness: 0.8, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
        );
        ink.position.set(0, -0.035, 0.0145);
        piv.add(ink);
        g.add(piv);
      });
      return shadowed(g);
    },
  },
  // ---- 第四关（指南）
  shiche: {
    id: 'shiche',
    name: '试车记',
    desc: '棚门柱搁板上那卷书，卷面是师父的一页试车记。',
    note: {
      title: '试车记',
      body: `平旦试车。
校于午，挂鼓车。
仙人在辕右，鼓四。
右轮落，折，仙人背辕，鼓四。
止于台门，下撑。`,
      sign: '师 记',
    },
    build: (m) => textSheet(m, ITEMS.shiche.note!.body),
  },
  xuanfeng: {
    id: 'xuanfeng',
    name: '三齿小轮',
    desc: '指南车后门备件槽里卡着的一只铜齿轮，只有三个齿，齿大得像三瓣。中间一个方孔。',
    build: (m) => gearItem(m, 3),
  },
  shichi: {
    id: 'shichi',
    name: '十齿小轮',
    desc: '车棚工具架上挂着的一只铜齿轮，十个齿，齿细细密密的。中间一个方孔。',
    build: (m) => gearItem(m, 10),
  },
  xia: {
    id: 'xia',
    name: '铜辖',
    desc: '一枚小小的铜辖，卡在卷轴的轴头里。一头圆帽，一根细杆——是插进贯心轴的销子：木仙人脚下的铜轴套上有个孔。',
    build: (m) => {
      const g = new THREE.Group();
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.7, 12), m.bronze);
      rod.rotation.z = Math.PI / 2;
      g.add(rod);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 12), m.bronze);
      head.position.x = 0.38;
      g.add(head);
      const eye = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.01, 8, 16), m.bronzeDark);
      eye.position.x = -0.37;
      g.add(eye);
      return shadowed(g);
    },
  },
  // ---- 第五关（昭明）：师父的两面镜子，见 level5/items5.ts
  ...ITEMS5,
  // ---- 第六关（律吕）：谱牍、特磬，见 level6/items6.ts
  ...ITEMS6,
  // ---- 第七关（流注）：木心，见 level7/items7.ts
  ...ITEMS7,
};
