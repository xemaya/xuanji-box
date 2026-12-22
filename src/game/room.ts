import * as THREE from 'three';
import type { Ctx } from './ctx';
import { ITEMS } from './items';
import { box, canvasTex, fitGrain, FONT_KAI, inlayText, lathe, shadowed } from './mats';
import { buildSky, type Sky } from './sky';
import { chapterOf } from './chapters';
import { buildStudy, Contact, moonThroughWindow, MOON_L2, MOON_REST, windowMoon, type HourName } from './study';

export interface Room {
  setNight(k: number): void;
  sky: Sky;
  /** 案上的小物件（第二关要往里添东西） */
  props: THREE.Group;
  /** 压信的铜镇尺 */
  weight: THREE.Group;
  /**
   * 夜色之外的另一层调子（第三关：夜深、烛短、天明）：各路光的倍率、四壁的色调、
   * 烛烧掉了多少（0..1）。改完调 applyMood()。
   */
  mood: { key: number; fill: number; hemi: number; moon: number; env: number; candle: number; burn: number; wall: THREE.Color; dust: number };
  applyMood(): void;
  /** 在别处添一支烛（各关自己的位置上用），跟着 mood 一起明暗 */
  addCandle(x: number, z: number, h: number, intensity: number): THREE.Group;
  /** 天色从这一关开局的时辰走到 to，k 0..1（第三关收尾天亮、第七关收尾日落） */
  hour(to: HourName, k: number): void;
  /** 窗里那轮月。白天的关开局调 moonDisc(false)；第八关自己管月的位置和明暗 */
  moonDisc(show: boolean): void;
  /** 月轮现在亮不亮（读档自检用，第七关的 `__l7.checkLoad()`） */
  moonShown(): boolean;
}

function flameTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 86, 2, 32, 70, 58);
  gr.addColorStop(0, 'rgba(255,255,240,1)');
  gr.addColorStop(0.25, 'rgba(255,214,120,0.95)');
  gr.addColorStop(0.6, 'rgba(255,120,30,0.35)');
  gr.addColorStop(1, 'rgba(255,80,0,0)');
  g.fillStyle = gr;
  g.beginPath();
  g.ellipse(32, 72, 20, 54, 0, 0, Math.PI * 2);
  g.fill();
  return canvasTex(c);
}

/** 书口：一叶叶的纸 */
function pageEdges(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#efe4c8';
  g.fillRect(0, 0, 256, 128);
  for (let y = 0; y < 128; y++) {
    const v = 120 + ((y * 7919) % 97);
    g.fillStyle = `rgba(${v},${v * 0.86},${v * 0.66},${0.25 + ((y * 31) % 10) / 24})`;
    g.fillRect(0, y, 256, 1);
  }
  return c;
}

let weave: THREE.CanvasTexture | null = null;
/** 书衣的布纹 */
function weaveTexture(): THREE.Texture {
  if (weave) return weave;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  for (let y = 0; y < 64; y += 4)
    for (let x = 0; x < 64; x += 4) {
      const v = ((x + y) / 4) % 2 ? 190 : 90;
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(x, y, 4, 4);
    }
  weave = new THREE.CanvasTexture(c);
  weave.wrapS = weave.wrapT = THREE.RepeatWrapping;
  weave.repeat.set(9, 7);
  return weave;
}

function bookLabel(name: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 368;
  const g = c.getContext('2d')!;
  g.fillStyle = '#d9cba6';
  g.fillRect(0, 0, 96, 368);
  g.strokeStyle = 'rgba(60,40,24,0.7)';
  g.lineWidth = 3;
  g.strokeRect(7, 7, 82, 354);
  g.fillStyle = '#2a1c12';
  g.font = `62px ${FONT_KAI}`;
  g.textAlign = 'center';
  [...name].forEach((ch, i) => g.fillText(ch, 48, 90 + i * 92));
  return c;
}

/** 各关的时辰，和要垫接触阴影的台面：[中心 x, 台面高, 中心 z, 宽, 深] */
const PLACES: { hour: HourName; top: [number, number, number, number, number] | null }[] = [
  { hour: '初夜', top: [0, 0, 0, 19, 11.5] },
  { hour: '夜深', top: [-19.5, 0, -2, 9.4, 9.4] },
  { hour: '夜半', top: [20.5, 0, -1.5, 11.6, 6.8] },
  { hour: '清晨', top: null },
  { hour: '近午', top: [0, 0, 23.3, 13, 10] },
  { hour: '午后', top: null },
  { hour: '申时', top: null },
  { hour: '日暮', top: [0, 0, 0, 19, 11.5] },
];

/** 书斋：一张旧案、两支烛、几件文房，四面是真的书架、窗和地砖 */
export function buildRoom(ctx: Ctx): Room {
  const { stage, mats } = ctx;
  const scene = stage.scene;

  // ---- 书案 ----
  const tableTex = mats.tex.table.clone();
  tableTex.wrapS = tableTex.wrapT = THREE.MirroredRepeatWrapping;
  tableTex.repeat.set(1.6, 1.0);
  tableTex.needsUpdate = true;
  const tableMat = new THREE.MeshPhysicalMaterial({ map: tableTex, color: new THREE.Color(1.25, 1.1, 1.0), roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.4 });
  if (mats.table) {
    const fit = (t: THREE.Texture) => {
      t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping;
      t.repeat.copy(tableTex.repeat);
      return t;
    };
    tableMat.normalMap = fit(mats.table.normalMap);
    tableMat.normalScale.setScalar(0.8);
    tableMat.roughnessMap = fit(mats.table.orm);
    tableMat.roughness = 0.72;
    tableMat.clearcoat = 0.16;
  }
  const table = box(19, 0.5, 11.5, tableMat, 0.06);
  table.position.y = -0.25;
  table.castShadow = false;
  scene.add(table);
  // 全景会从窗下平视主案。案面下要看得见牙板、缩进的四足和横枨。
  const under = new THREE.Group();
  const frame = (x: number, y: number, z: number, w: number, h: number, d: number, material: THREE.Material = mats.woodDark) => {
    const part = box(w, h, d, material, Math.min(.04, h / 5));
    part.position.set(x, y, z);
    under.add(part);
  };
  for (const end of [-1, 1]) {
    const x = end * 8.35;
    frame(x, -.95, 0, .4, .96, 10.15);
    frame(x, -6.75, 0, .3, .29, 9.55);
    frame(x, -6.23, 0, .24, .2, 9.55);
    frame(0, -.88, end * 4.77, 16.7, .78, .39, mats.carved);
    frame(0, -1.29, end * 4.77, 16.7, .12, .45);
    for (const side of [-1, 1]) {
      const z = side * 4.77;
      frame(x, -4.74, z, .57, 8.5, .57);
      frame(x, -8.78, z, .62, .26, .62, mats.bronzeDark);
      frame(x, -1.55, z, .62, .16, .62, mats.bronzeDark);
      for (let i = 0; i < 3; i++) frame(x - end * .66, -1.38 - .16*i, z, 1.25 - .28*i, .18, .26);
    }
  }
  scene.add(under);
  // ---- 光 ----
  const key = new THREE.SpotLight(0xffd7a3, 420, 40, 0.5, 0.85, 1.7);
  key.position.set(4.5, 11, 6.5);
  key.target.position.set(0, 1.4, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = 0.025;
  key.shadow.camera.near = 4;
  key.shadow.camera.far = 30;
  scene.add(key, key.target);
  const moon = new THREE.DirectionalLight(0x7f9be8, 0.75);
  moon.position.set(-7, 6, -8);
  scene.add(moon);
  const fill = new THREE.DirectionalLight(0xffc48a, 0.32);
  fill.position.set(-5, 3, 7);
  scene.add(fill);
  const hemi = new THREE.HemisphereLight(0x5a4a3a, 0x0c0806, 0.55);
  scene.add(hemi);

  // ---- 烛 ----
  const flameTex = flameTexture();
  const candles: { light: THREE.PointLight; flame: THREE.Sprite; wax: THREE.Mesh; h: number; base: number; seed: number }[] = [];
  const candle = (x: number, z: number, h: number, intensity: number) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const stick = lathe(
      [
        [0.0, 0],
        [0.42, 0],
        [0.44, 0.05],
        [0.2, 0.1],
        [0.09, 0.2],
        [0.08, h * 0.55],
        [0.14, h * 0.6],
        [0.08, h * 0.66],
        [0.08, h - 0.12],
        [0.3, h - 0.06],
        [0.32, h],
        [0.0, h],
      ],
      mats.bronze,
      32,
    );
    stick.rotation.x = -Math.PI / 2;
    g.add(stick);
    const wax = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.11, 0.8, 16),
      new THREE.MeshStandardMaterial({ color: 0xe9dcc0, roughness: 0.7, emissive: 0xff9a4a, emissiveIntensity: 0.25 }),
    );
    wax.position.y = h + 0.4;
    g.add(shadowed(wax));
    const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(2.2, 1.9, 1.5) }));
    flame.scale.set(0.3, 0.6, 1);
    flame.position.y = h + 1.02;
    g.add(flame);
    const light = new THREE.PointLight(0xff9a4a, intensity, 18, 1.8);
    light.position.y = h + 1.0;
    g.add(light);
    scene.add(g);
    candles.push({ light, flame, wax, h, base: intensity, seed: Math.random() * 10 });
    return g;
  };
  candle(-5.6, -2.4, 1.5, 34);
  candle(6.1, -3.1, 2.1, 26);

  // ---- 实景书斋 ----
  const study = buildStudy(stage.renderer, flameTex);
  scene.add(study.group);
  scene.environment = study.env;
  const moonWin = moonThroughWindow();
  scene.add(moonWin, moonWin.target);
  // 烛火的投影：点光照四周、不投影；另有一盏从火苗照向匣子的聚光，带影子
  const cast = candles.slice(0, 2).map((c) => {
    const l = new THREE.SpotLight(0xffb06c, 0, 26, 1.12, 0.7, 1.7);
    const at = c.light.getWorldPosition(new THREE.Vector3());
    l.position.copy(at);
    l.target.position.set(0, 0.9, 0.6);
    l.castShadow = true;
    l.shadow.mapSize.set(1024, 1024);
    l.shadow.camera.near = 0.6;
    l.shadow.camera.far = 24;
    l.shadow.bias = -0.0012;
    l.shadow.normalBias = 0.04;
    l.shadow.radius = 5;
    scene.add(l, l.target);
    return { l, c };
  });
  const contact = new Contact(stage.renderer, scene, 19, 11.5);
  const ground = new Contact(stage.renderer, scene, 90, 90, true);
  ground.place(0, -9, 0, 90, 90);
  scene.add(contact.mesh, ground.mesh);
  /** 现在是第几关：时辰、台面、案头那几盏灯都跟着它。0 是还没落过一次 */
  let chapter = 0;
  let turn: { to: HourName; k: number } | null = null;

  // ---- 文房 ----
  const props = new THREE.Group();
  scene.add(props);
  // 线装书一摞：书口露着一叶叶的纸，书脊上四眼线装
  const covers = [0x1d2a3d, 0x2b352b, 0x232c40];
  const leaves = canvasTex(pageEdges());
  leaves.wrapS = THREE.RepeatWrapping;
  covers.forEach((col, i) => {
    const b = new THREE.Group();
    const cloth = new THREE.MeshStandardMaterial({ color: col, roughness: 0.92, bumpMap: weaveTexture(), bumpScale: 0.6 });
    const pages = box(1.86, 0.13, 1.3, new THREE.MeshStandardMaterial({ map: leaves, color: 0xe2d2ae, roughness: 0.95 }));
    b.add(pages);
    for (const y of [-0.074, 0.074]) {
      const cover = box(1.92, 0.018, 1.36, cloth, 0.006);
      cover.position.y = y;
      b.add(cover);
    }
    // 四眼线
    const thread = new THREE.MeshStandardMaterial({ color: 0xd9cba4, roughness: 0.9 });
    const line = (x: number, z: number, w: number, d: number) => {
      const q = box(w, 0.006, d, thread);
      q.position.set(x, 0.086, z);
      b.add(q);
    };
    line(0.8, 0, 0.014, 1.34);
    for (const z of [-0.52, -0.18, 0.18, 0.52]) {
      line(0.88, z, 0.17, 0.014);
      const drop = box(0.006, 0.166, 0.014, thread);
      drop.position.set(0.963, 0, z);
      b.add(drop);
    }
    const label = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.92), new THREE.MeshStandardMaterial({ map: canvasTex(bookLabel(['历象考', '漏刻经', '灵台志'][i])), roughness: 0.9 }));
    label.rotation.x = -Math.PI / 2;
    label.position.set(-0.76, 0.0845, -0.14);
    label.receiveShadow = true;
    b.add(label);
    if (i === 2) {
      // 最上面一册里夹着半枚书签
      const mark = box(0.15, 0.012, 0.5, new THREE.MeshStandardMaterial({ color: 0x9c2a1f, roughness: 0.7 }), 0.004);
      mark.position.set(0.42, 0.03, 0.6);
      mark.rotation.y = 0.06;
      b.add(mark);
      const tassel = box(0.03, 0.01, 0.22, new THREE.MeshStandardMaterial({ color: 0xd6ad55, roughness: 0.6 }));
      tassel.position.set(0.42, 0.028, 0.93);
      b.add(tassel);
    }
    b.position.set(-5.9 + i * 0.07, 0.084 + i * 0.168, 2.6 - i * 0.05);
    b.rotation.y = 0.35 + i * 0.13;
    props.add(b);
  });
  // 卷轴
  const scroll = new THREE.Group();
  const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 2.3, 24), new THREE.MeshStandardMaterial({ map: mats.tex.paper, roughness: 0.9 }));
  roll.rotation.z = Math.PI / 2;
  scroll.add(roll);
  for (const sx of [-1, 1]) {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.2, 14), mats.woodDark);
    knob.rotation.z = Math.PI / 2;
    knob.position.x = sx * 1.25;
    scroll.add(knob);
  }
  const tie = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.05, 24), new THREE.MeshStandardMaterial({ color: 0x6b1f1a, roughness: 0.8 }));
  tie.rotation.z = Math.PI / 2;
  scroll.add(tie);
  scroll.position.set(6.6, 0.14, 0.9);
  scroll.rotation.y = 1.25;
  props.add(scroll);
  // 砚：一方端石，池里还汪着一点残墨
  const ink = new THREE.Group();
  {
    const stone = new THREE.MeshStandardMaterial({ color: 0x1b1620, roughness: 0.62, metalness: 0, envMapIntensity: 0.55 });
    const rr = (path: THREE.Path, w: number, h: number, r: number) => {
      path.moveTo(-w / 2 + r, -h / 2);
      path.lineTo(w / 2 - r, -h / 2);
      path.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
      path.lineTo(w / 2, h / 2 - r);
      path.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
      path.lineTo(-w / 2 + r, h / 2);
      path.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
      path.lineTo(-w / 2, -h / 2 + r);
      path.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
    };
    const rim = new THREE.Shape();
    rr(rim, 1.14, 0.8, 0.1);
    const hole = new THREE.Path();
    rr(hole, 0.98, 0.64, 0.13);
    rim.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(rim, { depth: 0.13, bevelEnabled: true, bevelSize: 0.014, bevelThickness: 0.014, bevelSegments: 3, curveSegments: 10 });
    g.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(g, stone);
    ring.position.y = 0.016;
    // 砚堂往砚池斜下去
    const bed = new THREE.PlaneGeometry(1.0, 0.66, 40, 2);
    const q = bed.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < q.count; k++) q.setZ(k, 0.105 - 0.075 * THREE.MathUtils.smoothstep(-q.getX(k), 0.12, 0.34));
    bed.computeVertexNormals();
    bed.rotateX(-Math.PI / 2);
    const floorOfInk = new THREE.Mesh(bed, stone);
    floorOfInk.position.y = 0.016;
    const base = box(1.1, 0.04, 0.76, stone, 0.012);
    base.position.y = 0.02;
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.6), new THREE.MeshPhysicalMaterial({ color: 0x030304, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.04 }));
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(-0.35, 0.078, 0);
    ink.add(base, ring, floorOfInk, pool);
    // 半锭墨搁在砚边
    const stick = box(0.52, 0.1, 0.16, new THREE.MeshStandardMaterial({ color: 0x0b0a0c, roughness: 0.42 }), 0.02);
    stick.position.set(0.26, 0.212, -0.33);
    stick.rotation.set(0, 0.1, 0);
    const mark = inlayText('松烟', 0.34, 0.1, { px: 190 });
    mark.rotation.x = -Math.PI / 2;
    mark.position.set(0.26, 0.2635, -0.33);
    mark.rotation.z = 0.1;
    ink.add(stick, mark);
  }
  ink.position.set(-3.6, 0, 3.9);
  ink.rotation.y = -0.2;
  props.add(ink);
  // 笔：竹管、骨斗、用秃了的狼毫，枕在一座小铜山上
  const brush = new THREE.Group();
  {
    const bamboo = new THREE.MeshStandardMaterial({ color: 0x8a6233, roughness: 0.48 });
    const turned = (pts: [number, number][], mat: THREE.Material) => new THREE.Mesh(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), 18), mat);
    brush.add(
      turned([[0, 0.86], [0.03, 0.86], [0.034, 0.84], [0.034, 0.32], [0.037, 0.31], [0.034, 0.3], [0.036, -0.72]], bamboo),
      turned([[0.036, -0.7], [0.046, -0.72], [0.05, -0.8], [0.043, -0.84]], new THREE.MeshStandardMaterial({ color: 0xcdbb92, roughness: 0.5 })),
      turned([[0.041, -0.83], [0.055, -0.92], [0.046, -1.02], [0.024, -1.12], [0, -1.2]], new THREE.MeshStandardMaterial({ color: 0x120d0b, roughness: 0.85 })),
    );
    // 笔杆尾着案，笔头翘起来，枕在山坳里
    brush.rotation.set(Math.PI / 2 + 0.1, 0, 0.9);
    brush.position.set(-2.32, 0.09, 4.12);
    const outline = new THREE.SplineCurve([[-0.36, 0], [-0.33, 0.07], [-0.25, 0.15], [-0.17, 0.1], [-0.1, 0.24], [-0.045, 0.13], [0.045, 0.13], [0.11, 0.2], [0.18, 0.09], [0.26, 0.13], [0.33, 0.06], [0.36, 0]].map(([x, y]) => new THREE.Vector2(x, y)));
    const hill = new THREE.Shape(outline.getPoints(60));
    const rest = new THREE.Mesh(new THREE.ExtrudeGeometry(hill, { depth: 0.1, bevelEnabled: true, bevelSize: 0.016, bevelThickness: 0.02, bevelSegments: 3 }), mats.bronzeDark);
    rest.position.set(-1.8, 0.012, 3.71);
    rest.rotation.y = -0.907;
    props.add(rest);
  }
  props.add(brush);
  shadowed(props);

  // ---- 师父的信 + 镇尺 ----
  const weight = new THREE.Group();
  {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 720;
    const g = c.getContext('2d')!;
    const img = mats.tex.paper.image as CanvasImageSource | undefined;
    if (img && (img as HTMLImageElement).width > 8) g.drawImage(img, 0, 0, c.width, c.height);
    else {
      g.fillStyle = '#d9c7a0';
      g.fillRect(0, 0, c.width, c.height);
    }
    g.fillStyle = 'rgba(30,18,10,0.82)';
    g.font = `34px ${FONT_KAI}`;
    g.textAlign = 'center';
    // 竖排的字迹，远看只见行气
    const lines = ['吾徒亲启', '为师一生所学尽藏此匣', '匣有四面各镇一象', '四象归位璇玑自开', '夜观北斗方知寒暑流转', '仰察列星始觉岁月推移', '当以镜照之'];
    lines.forEach((ln, i) => {
      const x = c.width - 70 - i * 62;
      [...ln].forEach((ch, j) => g.fillText(ch, x, 110 + j * 44));
    });
    g.fillStyle = '#9c3524';
    g.fillRect(45, 563, 64, 88);
    g.strokeStyle = '#f2d8ad';
    g.strokeRect(49, 567, 56, 80);
    g.fillStyle = '#f2d8ad';
    g.fillText('璇', 77, 601);
    g.fillText('玑', 77, 638);
    const tex = canvasTex(c);
    const letter = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.4), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
    letter.rotation.set(-Math.PI / 2, 0, -0.28);
    letter.position.set(3.64, 0.012, 2.1);
    letter.receiveShadow = true;
    scene.add(letter);
    // 镇尺：一条扁铜尺，两头收一道金线
    const bar = box(1.0, 0.085, 0.21, mats.bronze, 0.012);
    bar.position.y = 0.0425;
    weight.add(bar);
    for (const sx of [-1, 1]) {
      const cap = box(0.035, 0.09, 0.215, mats.gold, 0.008);
      cap.position.set(sx * 0.46, 0.0435, 0);
      weight.add(cap);
    }
    weight.position.set(3.88, 0, 1.16);
    weight.rotation.y = 0.28;
    scene.add(shadowed(weight));

    // 信的机位与拾取
    ctx.rig.add({ id: 'desk', parent: 'overview', target: new THREE.Vector3(3.64, 0, 2.1), yaw: 0.25, pitch: 1.05, dist: 5.2, yawRange: 0.5, pitchMin: 0.7, pitchMax: 1.3, label: '案头' });
    const chest = new THREE.Box3(new THREE.Vector3(-2.22, .32, -1.73), new THREE.Vector3(2.22, 3.46, 1.73));
    const block = new THREE.Vector3();
    const visibleAt = (ray: THREE.Ray, distance: number) => !ray.intersectBox(chest, block) || block.distanceTo(ray.origin) > distance;
    const available = () => !ctx.state.has('l2_start') && ['overview', 'desk'].includes(ctx.rig.current.id);
    const read = () => {
      if (ctx.state.has('got_letter')) {
        ctx.inv.click('letter');
        return;
      }
      ctx.sfx.paper();
      letter.visible = false;
      ctx.state.batch(() => {
        ctx.state.set('got_letter');
        ctx.inv.add('letter', true);
      });
      void ctx.hud.showNote(ITEMS.letter.note!).then(() => {
        ctx.hud.say(ctx.inv.has('lens') ? '信纸上似乎还留着另一层墨迹。' : '信已收好。朱雀下方，有一只上闩的暗屉。', 5);
      });
    };
    letter.visible = !ctx.state.has('got_letter') && !ctx.state.has('l2_start');
    ctx.stage.onUpdate(() => { if (ctx.state.has('l2_start')) letter.visible = false; });
    for (const target of [letter, weight]) ctx.input.add(target, {
      views: ['overview'], enabled: available, visibleAt, onClick: read,
      onHover: on => { letter.material.emissive.setHex(on ? 0x432711 : 0); },
    });
    for (const [item, text] of [
      [scroll, '一卷寻常字帖。朱绳打的结，还是师父的手法。'],
      [brush, '笔尖的墨早干了。我给师父磨过许多年的墨。'],
      [ink, '砚池里留着浅浅的一圈墨痕。'],
    ] as const) ctx.input.add(item, { views: ['overview'], enabled: available, visibleAt, onClick: () => ctx.hud.say(text, 3) });
  }

  // ---- 浮尘 ----
  const DN = 420;
  const dpos = new Float32Array(DN * 3);
  const dseed = new Float32Array(DN);
  for (let i = 0; i < DN; i++) {
    dpos[i * 3] = (Math.random() - 0.5) * 16;
    dpos[i * 3 + 1] = Math.random() * 8;
    dpos[i * 3 + 2] = (Math.random() - 0.5) * 12;
    dseed[i] = Math.random() * 100;
  }
  const dgeo = new THREE.BufferGeometry();
  dgeo.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
  // 一粒尘：中间亮、边上化开，凑近了也不是方块
  const mote = document.createElement('canvas');
  mote.width = mote.height = 32;
  const mg = mote.getContext('2d')!;
  const soft = mg.createRadialGradient(16, 16, 0, 16, 16, 16);
  soft.addColorStop(0, 'rgba(255,255,255,1)');
  soft.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  soft.addColorStop(1, 'rgba(255,255,255,0)');
  mg.fillStyle = soft;
  mg.fillRect(0, 0, 32, 32);
  const dustMat = new THREE.PointsMaterial({ map: canvasTex(mote), color: 0xffd9a6, size: 0.034, transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true });
  const dust = new THREE.Points(dgeo, dustMat);
  scene.add(dust);

  // ---- 终章的星空 ----
  const sky = buildSky();
  scene.add(sky.group);

  stage.onUpdate((dt, t) => {
    for (const c of candles) {
      const f = 0.86 + Math.sin(t * 9.3 + c.seed) * 0.05 + Math.sin(t * 23.1 + c.seed * 2) * 0.04 + Math.sin(t * 3.1 + c.seed) * 0.05;
      c.light.intensity = c.base * f * nightDim * mood.candle * (chapter === 1 && candles.indexOf(c) < 2 ? 0.42 : 1);
      const fs = 0.35 + 0.65 * mood.candle;
      c.flame.scale.set(0.3 * fs * (0.94 + (f - 0.86) * 0.9), 0.6 * fs * (0.9 + (f - 0.86) * 2.4), 1);
    }
    enter();
    if (chapter === 1) for (const { l, c } of cast) l.intensity = c.light.intensity * 3.1;
    study.flicker(t);
    if (contact.mesh.visible) contact.update(dt);
    if (study.group.visible) ground.update(dt);
    const p = dgeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < DN; i++) {
      let y = p.getY(i) + dt * (0.03 + (dseed[i] % 1) * 0.04);
      if (y > 8) y = 0;
      p.setY(i, y);
      p.setX(i, p.getX(i) + Math.sin(t * 0.3 + dseed[i]) * dt * 0.03);
    }
    p.needsUpdate = true;
    sky.update(dt, t, stage.sceneHeight);
  });

  const tone = new THREE.Color();
  let disc = true;
  let nightDim = 1;
  let night = 0;
  const mood = { key: 1, fill: 1, hemi: 1, moon: 1, env: 1, candle: 1, burn: 0, wall: new THREE.Color(1, 1, 1), dust: 1 };
  const base = { key: key.intensity, moon: moon.intensity, fill: fill.intensity, hemi: hemi.intensity, env: scene.environmentIntensity };
  const apply = () => {
    // 开新一关时各关自己先摆灯、再轮到每帧的检查：这里先认关，免得按上一关的时辰摆
    if (chapterOf(ctx.state).n !== chapter) return enter();
    const k = night;
    under.visible = k < .98;
    nightDim = 1 - 0.55 * k;
    key.intensity = base.key * (1 - 0.86 * k) * mood.key;
    fill.intensity = base.fill * (1 - 0.7 * k) * mood.fill;
    hemi.intensity = base.hemi * (1 - 0.5 * k) * mood.hemi;
    moon.intensity = base.moon * (1 + 1.2 * k) * mood.moon;
    scene.environmentIntensity = base.env * (1 - 0.45 * k) * mood.env;
    study.group.visible = ground.mesh.visible = k < 0.98;
    const now = PLACES[Math.max(0, chapter - 1)];
    study.set(now.hour, turn?.to ?? now.hour, turn?.k ?? 0, tone.copy(mood.wall).multiplyScalar(1 - k));
    if (chapter !== 8) windowMoon.k.value = disc && chapter < 4 ? 1 : 0;
    moonWin.intensity = chapter === 1 ? 2.6 * (1 - 0.6 * k) * mood.moon : 0;
    if (chapter === 1) {
      moon.intensity *= 0.35;
      fill.intensity *= 2.2;
    }
    sky.set(k);
    dustMat.opacity = (0.38 + 0.3 * k) * mood.dust;
    // 烛：烧短了，火苗和光跟着矮下去；灭了就只剩一截蜡
    for (const c of candles) {
      const len = 1 - 0.72 * mood.burn;
      c.wax.scale.y = len;
      c.wax.position.y = c.h + 0.4 * len;
      c.flame.position.y = c.h + 0.8 * len + 0.22;
      c.light.position.y = c.h + 0.8 * len + 0.2;
      c.flame.visible = mood.candle > 0.02;
    }
  };
  /** 换了关：时辰、台面、案头带影的几盏灯一起换。灯的数目只在这时变，过场是暗的 */
  const enter = (): void => {
    const n = chapterOf(ctx.state).n;
    if (n === chapter) return;
    chapter = n;
    turn = null;
    fitGrain(scene);
    const at = PLACES[n - 1].top;
    contact.mesh.visible = !!at;
    if (at) contact.place(...at);
    ground.place(0, -9, 0, 90, 90);
    moonWin.visible = n === 1;
    if (n !== 8) windowMoon.at.value.copy(n === 2 ? MOON_L2 : MOON_REST);
    // 第二关的月光看得见来路（照进三环的那一束），打在器物上的冷光也从那边来
    if (n === 2) moon.position.set(-25.5, 7.9, -16).setLength(12);
    else moon.position.set(-7, 6, -8);
    for (const { l } of cast) l.visible = n === 1;
    apply();
  };
  apply();
  return {
    sky,
    props,
    weight,
    mood,
    applyMood: apply,
    addCandle(x: number, z: number, h: number, intensity: number) {
      const g = candle(x, z, h, intensity);
      apply();
      return g;
    },
    setNight(k: number) {
      night = k;
      apply();
    },
    hour(to: HourName, k: number) {
      turn = { to, k };
      apply();
    },
    moonDisc(show: boolean) {
      disc = show;
      apply();
    },
    moonShown() {
      return windowMoon.k.value > 0;
    },
  };
}
