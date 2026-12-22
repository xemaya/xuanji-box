import * as THREE from 'three';
import type { Ctx } from '../ctx';
import { canvasTex, hitMat, textCanvas } from '../mats';
import { buildHuangzhong } from './huangzhong6';
import { LU1, ZHI } from './logic';
import { envScale } from './tex6';

/**
 * 候气案：鼓形紫檀圆案，十二根铜律管竖着藏在案身里，管口与案面齐平、口里实着一撮葭灰
 * （《续汉书·律历志》候气「以葭莩灰抑其内端」）。案沿两圈错金：内圈律名（第一关那十二个字）、外圈十二辰，
 * 黄钟在子、正北（-Z）；案身正面一道错金横带刻那一句规则。案心一面铜盖，是声锁：盖面一圈六道细槽，回显奏过的音。
 *
 * 本地原点在案脚地面中心；字头朝外（照式盘的刻法），从南边的镜头看北半圈是正的。
 */
export const QI_R = 3.6;
export const QI_H = 4.0;
const MOUTH_R = 2.3;
const LU_R = 2.86;
const ZHI_R = 3.34;
const LID_R = 1.62;
const SLOT_R = 0.98;
/**
 * 案身正面错金那一句（2026-12-21 第一波）：把两条只在提示里的约定用白话刻到器物上——
 * 「去一」留三分之二、「益一」加三分之一、「本律为首」是数隔八时从本律算第一个。
 * 长度和原来相仿（原句 34 字，这句 31 字），错金带的画布放得下。
 */
export const RULE = '黄钟八十一　三分去一留其二　三分益一加其一　隔八本律为首';

/** 第 i 律（= 第 i 辰）在案面上的方位：子在 -Z，卯在 -X（东），午在 +Z，酉在 +X（西） */
const dirOf = (i: number) => {
  const a = (i * Math.PI) / 6;
  return new THREE.Vector3(-Math.sin(a), 0, -Math.cos(a));
};
/** 第 k 道槽：从镜头看，从正北起顺时针（北 → 西 → 南 → 东） */
const slotDir = (k: number) => {
  const a = (k * Math.PI) / 3;
  return new THREE.Vector3(Math.sin(a), 0, -Math.cos(a));
};

interface Puff {
  at: THREE.Vector3;
  t: number;
  n: number;
  /** 往哪边散（吹散槽里的灰用：往外） */
  out?: THREE.Vector3;
  strength: number;
}

export interface Qi {
  root: THREE.Group;
  /** 案面高（本地 y） */
  top: number;
  mouths: THREE.Vector3[];
  /** 律名字（发亮用） */
  luGlyph: THREE.Mesh[];
  zones: { rim: THREE.Mesh; lid: THREE.Mesh; well: THREE.Mesh };
  lid: THREE.Group;
  /** 案心井里卧着磬的位置 */
  wellAt: THREE.Group;
  /** 黄钟管（结局升起） */
  huangzhong: THREE.Group;
  /** 案面、井底两块平的漆面的材质（本关拿去压冷轮廓光的反光，见 tex6 capDirSpecular） */
  lacquer: THREE.MeshStandardMaterial[];
  /** 管口灰飞：律 i */
  puff(i: number, strength?: number): void;
  /** 律名亮一下 */
  flash(i: number): void;
  /** 槽回显：slots 里的律（空槽不显示） */
  showSlots(slots: readonly number[]): void;
  /** 判错：槽里的灰一口气吹散 */
  scatter(): void;
  /** 判对：灰沉下去（0 … 1，补间由关卡驱动） */
  setSink(k: number): void;
  /** 铜盖转开（0 合 … 1 开） */
  setLid(k: number): void;
  /** 结局的星：从律 a 管口上方到律 b 管口上方拉一道灰连成的亮线，dur 秒画完；frac < 1 画到一半就散（仲吕回不到黄钟） */
  streak(a: number, b: number, dur: number, frac?: number): Promise<void>;
  /** 星从管口上方升到半空（0 … 1）：画的时候贴着管口，镜头抬起来时整颗升上去 */
  starLift(k: number): void;
  /** 星落下去（0 … 1）：半空的亮线往下沉、淡掉，案面上显出灰线——十二个管口各一个尖角，中间落进了井里；黄钟那一角缺一条边 */
  starFade(k: number): void;
  /** 读档到结局后：直接摆上案面的灰线星。edges 是 [律 a, 律 b, 画到几成]，不到一成的那道画成散开的灰 */
  starRest(edges: readonly (readonly [number, number, number])[]): void;
  /** 收掉星（重演结局前用） */
  starClear(): void;
  /** 黄钟管那盏暖灯（0 … 1）：管升起来以后它是画面里最亮的东西 */
  hzLight(k: number): void;
  update(dt: number): void;
}

function ashTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.4, 'rgba(255,255,255,0.45)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return canvasTex(c);
}

/** 字头朝外的一个字，平铺在案面上 */
function flatGlyph(ch: string, size: number, dir: THREE.Vector3, r: number, y: number, color: number, emissive: number): THREE.Mesh {
  const m = new THREE.MeshStandardMaterial({
    map: canvasTex(textCanvas(ch, { w: 128, h: 128 })),
    color,
    emissive,
    emissiveIntensity: 0,
    metalness: 1,
    roughness: 0.3,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), m);
  mesh.rotation.order = 'YXZ';
  mesh.rotation.x = -Math.PI / 2;
  // 平面本地 +Y（字头）转到 dir（朝外）
  mesh.rotation.y = Math.atan2(-dir.x, -dir.z);
  mesh.position.copy(dir).multiplyScalar(r).setY(y);
  mesh.renderOrder = 2;
  return mesh;
}

export function buildQi(ctx: Ctx): Qi {
  const { mats, sfx } = ctx;
  void sfx;
  const root = new THREE.Group();
  const top = QI_H;
  // 紫檀：深紫褐，清漆。压暗、去饱和一档：玩家机位里它最大、最红、在正中，比编钟还抢（G5 美术第四、五轮，主 session）
  const zitan = mats.wood.clone();
  zitan.color = new THREE.Color(0.27, 0.2, 0.19);
  zitan.clearcoat = 0.38;
  const zitanDark = zitan.clone();
  zitanDark.color = new THREE.Color(0.17, 0.122, 0.116);
  zitanDark.side = THREE.DoubleSide;
  // 案上的细金线、铜盖的金边：本关自己一份，暗一点、糙一点（G5 关口提了曝光以后，盖边上几个点炸成纯白）
  const gold6 = mats.gold.clone();
  gold6.color = new THREE.Color(0xc89c56);
  gold6.roughness = 0.36;

  // 鼓形案身：上下收、中间微鼓，两道铜箍
  const body = new THREE.Mesh(
    new THREE.LatheGeometry(
      (
        [
          [0, 0.0],
          [QI_R - 0.5, 0.0],
          [QI_R - 0.35, 0.25],
          [QI_R - 0.12, 1.4],
          [QI_R - 0.05, 2.4],
          [QI_R - 0.12, top - 0.55],
          [QI_R - 0.22, top - 0.3],
          // 案心的井：案身顶上留一个圆口，井壁、井底都是案身自己
          [LID_R - 0.08, top - 0.3],
          [LID_R - 0.08, top - 0.97],
          [0, top - 0.97],
        ] as [number, number][]
      ).map(([r, y]) => new THREE.Vector2(r, y)),
      64,
    ),
    zitanDark,
  );
  body.castShadow = body.receiveShadow = true;
  root.add(body);
  // 案身、案面只吃一半环境光：玩家机位里案子一半以上的亮来自环境反射，比编钟还亮（G5 第六轮量的）
  envScale(body, 0.5);
  for (const y of [0.5, top - 0.75]) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(QI_R - 0.17 + (y > 1 ? 0.03 : -0.05), 0.045, 8, 64), mats.bronzeDark);
    hoop.rotation.x = Math.PI / 2;
    hoop.position.y = y;
    root.add(hoop);
  }
  // 案面：一块圆板，十二个管口打穿、中间一个井
  const shape = new THREE.Shape();
  shape.absarc(0, 0, QI_R, 0, Math.PI * 2, false);
  const mouths: THREE.Vector3[] = [];
  for (let i = 0; i < 12; i++) {
    const d = dirOf(i).multiplyScalar(MOUTH_R);
    mouths.push(new THREE.Vector3(d.x, top, d.z));
    const h = new THREE.Path();
    h.absarc(d.x, -d.z, 0.2, 0, Math.PI * 2, true);
    shape.holes.push(h);
  }
  {
    const h = new THREE.Path();
    h.absarc(0, 0, LID_R - 0.08, 0, Math.PI * 2, true);
    shape.holes.push(h);
  }
  const slabGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.05, bevelSegments: 2, curveSegments: 48 });
  slabGeo.rotateX(-Math.PI / 2);
  // UV 按平面坐标铺木纹
  {
    const pos = slabGeo.attributes.position;
    const uv = slabGeo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / 7 + 0.5, pos.getZ(i) / 7 + 0.5);
  }
  const slab = new THREE.Mesh(slabGeo, zitan);
  // 挤出 0.3、上下倒角各 0.04：顶面正好落在 top
  slab.position.y = top - 0.34;
  slab.castShadow = slab.receiveShadow = true;
  root.add(slab);
  envScale(slab, 0.5);
  // 案沿两圈细铜线，把字圈框起来
  for (const r of [2.62, 3.1, 3.55]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.018, r + 0.018, 96), gold6);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = top + 0.012;
    root.add(ring);
  }
  // 律名、十二辰
  const luGlyph: THREE.Mesh[] = [];
  for (let i = 0; i < 12; i++) {
    const g = flatGlyph(LU1[i], 0.42, dirOf(i), LU_R, top + 0.014, 0xe9be68, 0xffc860);
    root.add(g);
    luGlyph.push(g);
    root.add(flatGlyph(ZHI[i], 0.3, dirOf(i), ZHI_R, top + 0.014, 0xc9a058, 0x000000));
  }
  // 管口：铜沿 + 葭灰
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
  const ashMat = new THREE.MeshStandardMaterial({ map: canvasTex(ashC), color: 0x9a9088, roughness: 1 });
  // 管口铜唇：本关一份，暗一点（曝光提上去以后，近处几只唇上的高光炸白）
  const lipMat6 = mats.bronze.clone();
  lipMat6.color = new THREE.Color(1.2, 1.02, 0.76);
  lipMat6.roughness = Math.min(1, mats.bronze.roughness + 0.08);
  for (const m of mouths) {
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.035, 8, 24), lipMat6);
    lip.rotation.x = Math.PI / 2;
    lip.position.copy(m).setY(top + 0.01);
    root.add(lip);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.4, 20, 1, true), mats.bronzeDark);
    tube.position.copy(m).setY(top - 0.2);
    root.add(tube);
    const ash = new THREE.Mesh(new THREE.CircleGeometry(0.18, 20), ashMat);
    ash.rotation.x = -Math.PI / 2;
    ash.position.copy(m).setY(top - 0.07);
    root.add(ash);
  }
  // 案身正面那一句：错金横带（弧形，朝南）
  {
    const c = textCanvas(RULE, { w: 4096, h: 160, px: 112 });
    const t = canvasTex(c);
    const arc = (150 * Math.PI) / 180;
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(QI_R - 0.08, QI_R - 0.08, 0.32, 96, 1, true, -arc / 2, arc),
      new THREE.MeshStandardMaterial({ map: t, color: 0xe9be68, metalness: 1, roughness: 0.3, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    band.position.y = top - 1.05;
    band.renderOrder = 2;
    root.add(band);
  }

  // 井：案心下凹，磬卧在里面
  // 井里衬一层暗色（略小于井口，免得和案身的井壁打架）
  // 井壁、井底：紫檀本色（比案身暗），井底一层旧朱漆，不是平涂的色块
  const wellWall = zitanDark.clone();
  wellWall.side = THREE.BackSide;
  wellWall.color = new THREE.Color(0.14, 0.08, 0.07);
  const well = new THREE.Mesh(new THREE.CylinderGeometry(LID_R - 0.1, LID_R - 0.1, 0.66, 40, 1, true), wellWall);
  well.position.y = top - 0.65;
  root.add(well);
  const wellFloorMat = zitanDark.clone();
  wellFloorMat.side = THREE.FrontSide;
  wellFloorMat.color = new THREE.Color(0.2, 0.07, 0.05);
  wellFloorMat.roughness = 0.6;
  const wellFloor = new THREE.Mesh(new THREE.CircleGeometry(LID_R - 0.1, 40), wellFloorMat);
  wellFloor.rotation.x = -Math.PI / 2;
  wellFloor.position.y = top - 0.95;
  root.add(wellFloor);
  const wellAt = new THREE.Group();
  wellAt.position.y = top - 0.85;
  root.add(wellAt);

  // 铜盖：绕东北边上一根立轴转开；盖面一圈六道细槽
  const lid = new THREE.Group();
  const hinge = new THREE.Vector3(-LID_R * 0.7, top + 0.02, -LID_R * 0.7);
  const lidPivot = new THREE.Group();
  lidPivot.position.copy(hinge);
  root.add(lidPivot);
  lidPivot.add(lid);
  lid.position.copy(hinge).negate().setY(0);
  const lidMat = mats.bronze.clone();
  // 曝光提上去以后（G5 关口）盖沿正对镜头的一段炸白：暗一档、糙一点
  lidMat.color = new THREE.Color(0.86, 0.72, 0.52);
  lidMat.roughness = Math.min(1, mats.bronze.roughness + 0.06);
  {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(LID_R, LID_R, 0.12, 64), lidMat);
    disc.position.y = 0.0;
    disc.castShadow = disc.receiveShadow = true;
    lid.add(disc);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), lidMat);
    knob.position.y = 0.06;
    lid.add(knob);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(LID_R - 0.06, 0.03, 8, 64), gold6);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.065;
    lid.add(rim);
  }
  const slotGlyphs: THREE.Mesh[] = [];
  const slotAsh: THREE.Mesh[] = [];
  const slotGlyphTex = LU1.map((ch) => canvasTex(textCanvas(ch, { w: 128, h: 128, color: '#fff2d0' })));
  for (let k = 0; k < 6; k++) {
    const d = slotDir(k);
    // 槽：窄长的凹槽，四周一道凸起的铜唇
    const groove = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.03, 0.46), new THREE.MeshStandardMaterial({ color: 0x1a120c, roughness: 1 }));
    groove.position.copy(d).multiplyScalar(SLOT_R).setY(0.055);
    groove.rotation.y = Math.atan2(d.x, d.z);
    lid.add(groove);
    for (const [w, l, ox, oz] of [
      [0.32, 0.04, 0, 0.25],
      [0.32, 0.04, 0, -0.25],
      [0.04, 0.46, 0.14, 0],
      [0.04, 0.46, -0.14, 0],
    ]) {
      const lip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.035, l), lidMat);
      lip.position.set(ox, 0.03, oz);
      groove.add(lip);
    }
    // 薄灰：开局就积着一点，暗
    const film = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.42), new THREE.MeshStandardMaterial({ color: 0x3a3631, roughness: 1, transparent: true, opacity: 0.6 }));
    film.rotation.x = -Math.PI / 2;
    film.rotation.z = -Math.atan2(d.x, d.z);
    film.position.copy(groove.position).setY(0.072);
    lid.add(film);
    // 落进来的那一撮灰
    const pile = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3e3934, roughness: 1 }));
    pile.scale.set(0.7, 0.3, 1.3);
    pile.rotation.y = Math.atan2(d.x, d.z);
    pile.position.copy(groove.position).setY(0.07);
    pile.visible = false;
    lid.add(pile);
    slotAsh.push(pile);
    // 槽口亮出那一律的名字：字头朝北，从镜头看是正的
    const gm = new THREE.MeshBasicMaterial({ map: slotGlyphTex[0], color: 0xe8a850, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const g = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.4), gm);
    g.rotation.x = -Math.PI / 2;
    // 字就浮在槽里那撮灰上：灰落进槽，自己聚成那一律的字
    g.position.copy(d).multiplyScalar(SLOT_R).setY(0.11);
    g.renderOrder = 8;
    lid.add(g);
    slotGlyphs.push(g);
  }

  // 黄钟管：九寸铜律管，错金「黄钟」，结局从井里升起（模型在 huangzhong6.ts，拿到眼前用同一个）
  const huangzhong = new THREE.Group();
  {
    // 放大四分之一：结局机位里原来只有二十来像素宽，认不出是奖励（G5 美术第三轮）。藏着时整根在井底以下
    const hzModel = buildHuangzhong(mats);
    hzModel.scale.setScalar(1.25);
    huangzhong.add(hzModel);
    huangzhong.position.y = top - 2.75;
    huangzhong.visible = false;
    root.add(huangzhong);
  }

  // 点区
  const rimZone = new THREE.Mesh(new THREE.CylinderGeometry(QI_R + 0.1, QI_R + 0.1, 0.5, 32), hitMat());
  rimZone.position.y = top;
  root.add(rimZone);
  const lidZone = new THREE.Mesh(new THREE.CylinderGeometry(LID_R + 0.05, LID_R + 0.05, 0.4, 32), hitMat());
  // 点区跟着盖子走（盖子转开以后，井口的点区才露出来）
  lidZone.position.y = 0.08;
  lid.add(lidZone);
  const wellZone = new THREE.Mesh(new THREE.CylinderGeometry(LID_R, LID_R, 0.6, 32), hitMat());
  wellZone.position.y = top - 0.4;
  root.add(wellZone);

  // ---- 灰飞粒子：一个池子
  const N = 900;
  const geo = new THREE.BufferGeometry();
  const P = new Float32Array(N * 3);
  const A = new Float32Array(N);
  const S = new Float32Array(N);
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geo.setAttribute('alpha', new THREE.BufferAttribute(A, 1));
  geo.setAttribute('size', new THREE.BufferAttribute(S, 1));
  const ptsMat = new THREE.ShaderMaterial({
    uniforms: { map: { value: ashTexture() }, color: { value: new THREE.Color(1.0, 0.88, 0.7) }, uScale: { value: 1200 } },
    vertexShader: `uniform float uScale; attribute float alpha; attribute float size; varying float vA;
      void main(){ vA = alpha; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * uScale / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 color; varying float vA;
      void main(){ float a = texture2D(map, gl_PointCoord).a * vA; if (a < 0.003) discard; gl_FragColor = vec4(color * a, a); }`,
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
    const d = new THREE.Mesh(
      new THREE.PlaneGeometry(1.2, 1.2),
      new THREE.MeshBasicMaterial({ map: glowMat, color: 0xffc888, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    d.rotation.x = -Math.PI / 2;
    d.position.copy(m).setY(top + 0.03);
    d.renderOrder = 8;
    root.add(d);
    return d;
  });
  const glowT = new Array(12).fill(-1);
  const puffLamp = new THREE.PointLight(0xffc27a, 0, 2.6, 2);
  root.add(puffLamp);
  let lampT = -1;
  const lidCenter = new THREE.Vector3();
  const emit = (p: Puff) => {
    // 开盖时三处管口可能在盖下。灰从盖沿最短的缝飘出，管口的亮环仍在原位。
    lidCenter.copy(lid.position).applyQuaternion(lidPivot.quaternion).add(lidPivot.position);
    const dx = p.at.x - lidCenter.x, dz = p.at.z - lidCenter.z;
    const r0 = Math.hypot(dx, dz);
    const gap = !p.out && r0 < LID_R + .16 && Math.abs(lidPivot.rotation.y) > .05 ? (LID_R + .16 - r0) / Math.max(.001, r0) : 0;
    const source = gap > 0 ? p.at.clone().add(new THREE.Vector3(dx * gap, .08, dz * gap)) : p.at;
    for (let k = 0; k < p.n; k++) {
      const i = next;
      next = (next + 1) % N;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * 0.16;
      P[i * 3] = source.x + Math.cos(a) * r;
      P[i * 3 + 1] = source.y + 0.02;
      P[i * 3 + 2] = source.z + Math.sin(a) * r;
      if (p.out) {
        vel[i * 3] = p.out.x * (0.6 + Math.random()) + (Math.random() - 0.5) * 0.4;
        vel[i * 3 + 1] = 0.3 + Math.random() * 0.5;
        vel[i * 3 + 2] = p.out.z * (0.6 + Math.random()) + (Math.random() - 0.5) * 0.4;
      } else {
        vel[i * 3] = Math.cos(a) * (0.05 + Math.random() * 0.12);
        vel[i * 3 + 1] = (1.4 + Math.random() * 1.6) * p.strength;
        vel[i * 3 + 2] = Math.sin(a) * (0.05 + Math.random() * 0.12);
      }
      life[i] = 0;
      maxLife[i] = 1.6 + Math.random() * 1.6;
      S[i] = (p.out ? 0.06 : 0.1) + Math.random() * 0.12;
      A[i] = 0;
      amax[i] = 0.3;
      // 前三成是灰粒：细、亮、升得快，聚成一根细柱
      if (!p.out && k < p.n * 0.4) {
        P[i * 3] = source.x + Math.cos(a) * r * 0.5;
        P[i * 3 + 2] = source.z + Math.sin(a) * r * 0.5;
        vel[i * 3] *= 0.5;
        vel[i * 3 + 2] *= 0.5;
        vel[i * 3 + 1] = (2.4 + Math.random() * 2.2) * p.strength;
        maxLife[i] = 1.4 + Math.random() * 1.4;
        S[i] = 0.06 + Math.random() * 0.05;
        amax[i] = 1;
      }
    }
  };
  // ---- 结局的星：十二管口上方一个平面里，灰连成的亮线
  // 画的时候贴着管口（高 STAR_LOW），画完整颗升到半空（高 STAR_H，镜头抬起看钟架时它还在画面底下）。
  // 原来一直画在 1.7 高：俯看时每个尖比它的管口高出一截、后排的尖越过了案沿，读成悬在案面上方、和管口对不上的一张图（2026-12-12 冷玩）
  const STAR_H = 1.7;
  const STAR_LOW = 0.45;
  const starAt = (i: number) => mouths[i].clone().setY(top + STAR_H);
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xffd49a, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending });
  const haloMat = new THREE.MeshBasicMaterial({ color: 0xffb060, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending });
  const lineGeo = new THREE.CylinderGeometry(0.018, 0.018, 1, 6, 1, true);
  const haloGeo = new THREE.CylinderGeometry(0.07, 0.07, 1, 8, 1, true);
  lineGeo.translate(0, 0.5, 0);
  haloGeo.translate(0, 0.5, 0);
  interface Streak { g: THREE.Group; a: number; b: number; A: THREE.Vector3; B: THREE.Vector3; len: number; t: number; dur: number; frac: number; done: () => void; dying: number }
  // ---- 星落到案上：一张贴着案面的灰（G5 美术第三轮：浮着的亮线像法阵）；星形怎么摆见 drawTrace 上面
  const TN = 1024;
  const traceCanvas = document.createElement('canvas');
  traceCanvas.width = traceCanvas.height = TN;
  const traceTex = canvasTex(traceCanvas);
  const traceMat = new THREE.MeshStandardMaterial({
    map: traceTex,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    roughness: 1,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const trace = new THREE.Mesh(new THREE.PlaneGeometry(QI_R * 2, QI_R * 2), traceMat);
  trace.rotation.x = -Math.PI / 2;
  trace.position.y = top + 0.003;
  trace.renderOrder = 3;
  trace.visible = false;
  const decal = new THREE.Group();
  decal.add(trace);
  root.add(decal);
  let traceKey = '';
  // 落到案上的星：半空那颗（顶点在管口上方、半径 MOUTH_R）一边沉一边转、一边摊开，落定时
  // - 顶点摊到 STAR_OUT，{12/5} 星的内角在 STAR_OUT·cos75°/cos60° ≈ 1.74，留在井口（1.6）外面
  //   （G5 美术第五轮、主 session：原来内角全落进井里，案面上只剩管口边二十四截短线，读成一圈放射光）
  // - 转 STAR_SPIN：黄钟在子位（背对镜头，黄钟管升起来正好挡住），转过来以后缺的那一角朝着玩家；
  //   落定时十二个尖角夹在管口之间，管口、律名、十二辰都在星的凹口里，不压字
  // - 只画星的外轮廓：每道灰线两头各留一截（尖角到内角），十二道连成一个连续的星形；
  //   仲吕往黄钟那一道没走完，黄钟那一角缺一条边
  const STAR_OUT = 3.36;
  const STAR_IN = (STAR_OUT * Math.cos((5 * Math.PI) / 12)) / Math.cos((4 * Math.PI) / 12);
  const STAR_SPIN = (-165 * Math.PI) / 180;
  const SPREAD = STAR_OUT / MOUTH_R;
  const starPt = (a: number, r: number): [number, number] => [-Math.sin(a) * r, -Math.cos(a) * r];
  const tipAng = (i: number) => (i * Math.PI) / 6 + STAR_SPIN;
  const drawTrace = (edges: readonly (readonly [number, number, number])[]) => {
    const key = edges.map((e) => e.join(',')).join(';');
    if (key === traceKey) return;
    traceKey = key;
    const g = traceCanvas.getContext('2d')!;
    g.clearRect(0, 0, TN, TN);
    const S = TN / (QI_R * 2);
    const P = (v: THREE.Vector3) => [(v.x / (QI_R * 2) + 0.5) * TN, (v.z / (QI_R * 2) + 0.5) * TN] as const;
    const Q = ([x, z]: [number, number]): [number, number] => [(x / (QI_R * 2) + 0.5) * TN, (z / (QI_R * 2) + 0.5) * TN];
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    // 每道灰线两头的那一截：从尖角到内角（t 从尖角量起），带着画到多少
    interface Piece { tip: [number, number]; inner: [number, number]; from: number; to: number }
    const pieces: Piece[] = [];
    for (const [a, b, frac] of edges) {
      const sa = (b - a + 12) % 12 > 6 ? -1 : 1;
      const sb = (a - b + 12) % 12 > 6 ? -1 : 1;
      const tipA = Q(starPt(tipAng(a), STAR_OUT));
      const tipB = Q(starPt(tipAng(b), STAR_OUT));
      const inA = Q(starPt(tipAng(a) + (sa * Math.PI) / 12, STAR_IN));
      const inB = Q(starPt(tipAng(b) + (sb * Math.PI) / 12, STAR_IN));
      const L = Math.hypot(tipB[0] - tipA[0], tipB[1] - tipA[1]);
      const Lp = Math.hypot(inA[0] - tipA[0], inA[1] - tipA[1]);
      const f = Math.min(1, frac) * L;
      // 起头那截：从尖角往里走
      const fa = Math.min(1, f / Lp);
      if (fa > 0) pieces.push({ tip: tipA, inner: inA, from: 0, to: fa });
      // 收尾那截：从内角往尖角走，走到哪算哪
      const fb = Math.max(0, Math.min(1, (f - (L - Lp)) / Lp));
      if (fb > 0) pieces.push({ tip: tipB, inner: inB, from: 1 - fb, to: 1 });
    }
    const W = 0.085 * S;
    /** 一截的宽：尖角那头收成一点，往内角走越来越宽，到内角略收（两截在内角接上） */
    const widthAt = (t: number) => {
      const sm = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
      return W * (0.14 + 0.86 * sm(t / 0.55)) * (1 - 0.22 * sm((t - 0.78) / 0.22));
    };
    /** 一截的轮廓（t 从尖角 0 到内角 1，只取 from…to），k 是宽的倍数 */
    const outline = (pc: Piece, k: number, wob: number) => {
      const [x0, y0] = pc.tip;
      const [x1, y1] = pc.inner;
      const len = Math.hypot(x1 - x0, y1 - y0);
      const nx = -(y1 - y0) / len;
      const ny = (x1 - x0) / len;
      const N = 28;
      const L: [number, number][] = [];
      const R: [number, number][] = [];
      for (let i = 0; i <= N; i++) {
        const t = pc.from + ((pc.to - pc.from) * i) / N;
        const w = (widthAt(t) * k) / 2;
        const jl = wob * (rnd() - 0.5);
        const jr = wob * (rnd() - 0.5);
        const cx = x0 + (x1 - x0) * t;
        const cy = y0 + (y1 - y0) * t;
        L.push([cx + nx * (w + jl), cy + ny * (w + jl)]);
        R.push([cx - nx * (w + jr), cy - ny * (w + jr)]);
      }
      const ctx2 = (gg: CanvasRenderingContext2D) => {
        gg.beginPath();
        L.forEach(([x, y], i) => (i ? gg.lineTo(x, y) : gg.moveTo(x, y)));
        for (let i = R.length - 1; i >= 0; i--) gg.lineTo(R[i][0], R[i][1]);
        gg.closePath();
      };
      return { ctx2, x0, y0, x1, y1, nx, ny, len };
    };
    g.save();
    // 只落在案面上：井口、十二个管口都空着
    g.beginPath();
    g.arc(TN / 2, TN / 2, (QI_R - 0.14) * S, 0, Math.PI * 2);
    g.arc(TN / 2, TN / 2, (LID_R - 0.02) * S, 0, Math.PI * 2, true);
    g.clip();
    for (const m of mouths) {
      const [x, y] = P(m);
      g.beginPath();
      g.rect(0, 0, TN, TN);
      g.arc(x, y, 0.215 * S, 0, Math.PI * 2, true);
      g.clip();
    }
    // 管口一圈熏黑的焦痕（灰从管里冲出来的地方）
    for (const m of mouths) {
      const [x, y] = P(m);
      g.filter = 'blur(4px)';
      g.strokeStyle = 'rgba(26,12,6,0.5)';
      g.lineWidth = 0.08 * S;
      g.beginPath();
      g.arc(x, y, 0.25 * S, 0, Math.PI * 2);
      g.stroke();
    }
    g.filter = 'none';
    // 灰线：先一层糊开的薄灰，再一道有宽窄的灰，灰里顺着走向几丝深浅（像一笔扫过去，不是撒的点）
    for (const pc of pieces) {
      const o = outline(pc, 2.6, 0);
      g.filter = 'blur(6px)';
      g.fillStyle = 'rgba(206,198,184,0.16)';
      o.ctx2(g);
      g.fill();
    }
    g.filter = 'none';
    for (const pc of pieces) {
      const o = outline(pc, 1, 1.4);
      g.save();
      g.filter = 'blur(0.8px)';
      g.fillStyle = 'rgba(204,196,182,0.6)';
      o.ctx2(g);
      g.fill();
      g.filter = 'none';
      o.ctx2(g);
      g.clip();
      for (let k = 0; k < 9; k++) {
        const off = (rnd() - 0.5) * W * 0.9;
        const light = rnd() < 0.55;
        g.strokeStyle = light ? `rgba(236,230,218,${0.12 + rnd() * 0.22})` : `rgba(108,100,90,${0.1 + rnd() * 0.18})`;
        g.lineWidth = 0.8 + rnd() * 1.8;
        const t0 = rnd() * 0.25;
        const t1 = 0.75 + rnd() * 0.25;
        g.beginPath();
        g.moveTo(o.x0 + (o.x1 - o.x0) * t0 + o.nx * off, o.y0 + (o.y1 - o.y0) * t0 + o.ny * off);
        g.lineTo(o.x0 + (o.x1 - o.x0) * t1 + o.nx * off * 1.1, o.y0 + (o.y1 - o.y0) * t1 + o.ny * off * 1.1);
        g.stroke();
      }
      g.restore();
    }
    g.restore();
    traceTex.needsUpdate = true;
    // 金光层：同一个星形，细一点、软一点；压在灰上像余烬，不盖住灰（原来亮成一圈霓虹，灰线看不见）
    const gl = glowCanvas.getContext('2d')!;
    gl.clearRect(0, 0, TN, TN);
    gl.save();
    gl.beginPath();
    gl.arc(TN / 2, TN / 2, (QI_R - 0.14) * S, 0, Math.PI * 2);
    gl.arc(TN / 2, TN / 2, (LID_R - 0.02) * S, 0, Math.PI * 2, true);
    gl.clip();
    for (const pc of pieces) {
      gl.filter = 'blur(9px)';
      gl.fillStyle = 'rgba(255,200,120,0.3)';
      outline(pc, 2.2, 0).ctx2(gl);
      gl.fill();
      gl.filter = 'blur(1.2px)';
      gl.fillStyle = 'rgba(255,214,150,0.7)';
      outline(pc, 0.32, 0).ctx2(gl);
      gl.fill();
    }
    gl.filter = 'none';
    gl.restore();
    glowTex.needsUpdate = true;
  };
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = glowCanvas.height = TN;
  const glowTex = canvasTex(glowCanvas);
  const starGlowMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    color: new THREE.Color(1.5, 1.05, 0.6),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -5,
    polygonOffsetUnits: -5,
  });
  const glow = new THREE.Mesh(trace.geometry, starGlowMat);
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = top + 0.006;
  glow.renderOrder = 4;
  glow.visible = false;
  decal.add(glow);
  // 半空的星：一组亮线，落下时整组转、摊开
  const starG = new THREE.Group();
  starG.position.y = STAR_LOW - STAR_H;
  root.add(starG);
  // 黄钟管一道光柱：从高处落在管上，和第一关结局的光柱同一种画法（几层加色锥，中间亮、边上虚、越往上越淡）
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
  const streaks: Streak[] = [];
  const flashT = new Array(12).fill(-1);
  let shownSlots: readonly number[] = [];
  const slotT = new Array(6).fill(-1);

  return {
    root,
    top,
    mouths,
    luGlyph,
    zones: { rim: rimZone, lid: lidZone, well: wellZone },
    lid,
    wellAt,
    huangzhong,
    lacquer: [zitan, wellFloorMat],
    puff(i, strength = 1) {
      emit({ at: mouths[i], t: 0, n: Math.round(170 * strength), strength });
      glowT[i] = 0;
      puffLamp.position.copy(mouths[i]).setY(top + 0.35);
      lampT = 0;
    },
    flash(i) {
      flashT[i] = 0;
    },
    showSlots(slots) {
      for (let k = 0; k < 6; k++) {
        const on = k < slots.length;
        const was = k < shownSlots.length;
        if (on) {
          (slotGlyphs[k].material as THREE.MeshBasicMaterial).map = slotGlyphTex[slots[k]];
          if (!was || shownSlots[k] !== slots[k]) slotT[k] = 0;
        } else slotT[k] = -1;
        slotAsh[k].visible = on;
        slotAsh[k].scale.y = 0.3;
        (slotGlyphs[k].material as THREE.MeshBasicMaterial).opacity = on ? 0.85 : 0;
      }
      shownSlots = [...slots];
    },
    scatter() {
      for (let k = 0; k < 6; k++) {
        if (!slotAsh[k].visible) continue;
        const w = slotAsh[k].getWorldPosition(new THREE.Vector3());
        root.worldToLocal(w);
        emit({ at: w, t: 0, n: 30, strength: 0.4, out: slotDir(k) });
        slotAsh[k].visible = false;
        (slotGlyphs[k].material as THREE.MeshBasicMaterial).opacity = 0;
      }
      shownSlots = [];
    },
    setSink(k) {
      for (let s = 0; s < 6; s++) {
        slotAsh[s].scale.y = 0.3 * (1 - k);
        (slotGlyphs[s].material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - k) + 0.6 * Math.sin(k * Math.PI);
        if (k >= 1) slotAsh[s].visible = false;
      }
      if (k >= 1) shownSlots = [];
    },
    streak(a, b, dur, frac = 1) {
      return new Promise<void>((done) => {
        const A = starAt(a);
        const B = starAt(b);
        const g = new THREE.Group();
        g.position.copy(A);
        g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
        g.add(new THREE.Mesh(lineGeo, lineMat), new THREE.Mesh(haloGeo, haloMat));
        g.scale.set(1, 1e-3, 1);
        g.renderOrder = 9;
        starG.add(g);
        streaks.push({ g, a, b, A, B, len: A.distanceTo(B), t: 0, dur, frac, done, dying: -1 });
      });
    },
    starLift(k) {
      starG.position.y = (STAR_LOW - STAR_H) * (1 - k);
    },
    starFade(k) {
      starG.position.y = 0;
      // 半空的星往下沉、淡掉，案面上的灰显出来（G5 美术第二轮：结局后看不出发生过什么；第三轮：浮着的亮线带重影，像法阵）
      lineMat.opacity = 0.7 * (1 - k);
      haloMat.opacity = 0.22 * (1 - k) * (1 - k);
      // 一边沉一边转半圈、摊开，落定时和案面上的灰星对齐
      const e = k * k * (3 - 2 * k);
      const sc = 1 + (SPREAD - 1) * e;
      starG.rotation.y = STAR_SPIN * e;
      starG.scale.set(sc, 1, sc);
      decal.rotation.y = STAR_SPIN * (e - 1);
      decal.scale.set(sc / SPREAD, 1, sc / SPREAD);
      for (const st of streaks) {
        st.g.position.y = st.A.y - STAR_H * 0.92 * k;
        if (k >= 1) st.g.visible = false;
      }
      if (k > 0) drawTrace(streaks.map((st) => [st.a, st.b, st.frac] as const));
      trace.visible = glow.visible = k > 0;
      traceMat.opacity = Math.min(1, k * 1.2);
      starGlowMat.opacity = 0.5 * k;
      // 灰落回管口：每个星角上落一小撮
      if (k > 0 && k < 1 && Math.random() < 0.5) {
        const i = Math.floor(Math.random() * 12);
        emit({ at: starAt(i), t: 0, n: 3, strength: -0.25 });
      }
    },
    starRest(edges) {
      decal.rotation.y = 0;
      decal.scale.set(1, 1, 1);
      drawTrace(edges);
      trace.visible = glow.visible = true;
      traceMat.opacity = 1;
      starGlowMat.opacity = 0.5;
    },
    starClear() {
      for (const st of streaks) starG.remove(st.g);
      streaks.length = 0;
      starG.rotation.y = 0;
      starG.scale.set(1, 1, 1);
      starG.position.y = STAR_LOW - STAR_H;
      decal.rotation.y = 0;
      decal.scale.set(1, 1, 1);
      lineMat.opacity = 0.7;
      haloMat.opacity = 0.22;
      trace.visible = glow.visible = false;
      traceMat.opacity = 0;
      starGlowMat.opacity = 0;
      traceKey = '';
    },
    hzLight(k) {
      hzLamp.intensity = 85 * k;
      hzShaft.mat.uniforms.opacity.value = 0.22 * k;
      hzShaft.m.visible = k > 0.001;
    },
    setLid(k) {
      lidPivot.rotation.y = -k * 1.45;
      lidPivot.position.y = hinge.y + Math.sin(Math.min(1, k * 3) * Math.PI * 0.5) * 0.06;
    },
    update(dt) {
      // 点的像素大小跟着视口高、镜头视角走（窗口缩放、竖屏都对）
      const cam = ctx.stage.camera as THREE.PerspectiveCamera;
      ptsMat.uniforms.uScale.value = (ctx.stage.sceneHeight / 2) / Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
      for (let i = 0; i < N; i++) {
        if (maxLife[i] <= 0) continue;
        life[i] += dt;
        const k = life[i] / maxLife[i];
        if (k >= 1) {
          maxLife[i] = 0;
          A[i] = 0;
          continue;
        }
        P[i * 3] += vel[i * 3] * dt;
        P[i * 3 + 1] += vel[i * 3 + 1] * dt;
        P[i * 3 + 2] += vel[i * 3 + 2] * dt;
        vel[i * 3 + 1] *= 1 - dt * 0.9;
        vel[i * 3] += (Math.random() - 0.5) * dt * 0.2;
        vel[i * 3 + 2] += (Math.random() - 0.5) * dt * 0.2;
        S[i] += dt * (amax[i] > 0.5 ? 0.02 : 0.28);
        // 灰粒一闪一闪（斜阳里翻转的灰片）
        const tw = amax[i] > 0.5 ? 0.65 + 0.35 * Math.sin(life[i] * 23 + i) : 1;
        A[i] = Math.min(1, k * 8) * (1 - k) * (1 - k) * amax[i] * tw;
      }
      for (const st of streaks) {
        if (st.t < st.dur) {
          st.t = Math.min(st.dur, st.t + dt);
          const k = (st.t / st.dur) * st.frac;
          st.g.scale.y = Math.max(1e-3, st.len * k);
          // 线头上一直落着灰：这道线是灰连成的
          const head = st.A.clone().lerp(st.B, k);
          emit({ at: head, t: 0, n: 3, strength: 0.12 });
          if (st.t >= st.dur) {
            if (st.frac < 1) st.dying = 0;
            else st.done();
          }
        } else if (st.dying >= 0) {
          // 画不回去的那一道：线头散成灰往下落，线自己缩回去
          st.dying += dt;
          const k = Math.min(1, st.dying / 1.4);
          st.g.scale.y = Math.max(1e-3, st.len * st.frac * (1 - k));
          if (Math.random() < 0.6) emit({ at: st.A.clone().lerp(st.B, st.frac * (1 - k)), t: 0, n: 4, strength: -0.3 });
          if (k >= 1) {
            st.dying = -1;
            st.g.visible = false;
            st.done();
          }
        }
      }
      for (let i = 0; i < 12; i++) {
        if (glowT[i] < 0) continue;
        glowT[i] += dt;
        const k = glowT[i] / 1.8;
        (mouthGlow[i].material as THREE.MeshBasicMaterial).opacity = k >= 1 ? 0 : Math.min(1, k * 10) * (1 - k) * (1 - k);
        if (k >= 1) glowT[i] = -1;
      }
      if (lampT >= 0) {
        lampT += dt;
        const k = lampT / 1.6;
        puffLamp.intensity = k >= 1 ? 0 : Math.min(1, k * 10) * (1 - k) * (1 - k) * 8;
        if (k >= 1) lampT = -1;
      }
      geo.attributes.position.needsUpdate = true;
      (geo.attributes.alpha as THREE.BufferAttribute).needsUpdate = true;
      (geo.attributes.size as THREE.BufferAttribute).needsUpdate = true;
      for (let i = 0; i < 12; i++) {
        if (flashT[i] < 0) continue;
        flashT[i] += dt;
        const k = flashT[i] / 1.6;
        (luGlyph[i].material as THREE.MeshStandardMaterial).emissiveIntensity = k >= 1 ? 0 : 1.8 * Math.sin(Math.min(1, k * 4) * Math.PI * 0.5) * (1 - k);
        if (k >= 1) flashT[i] = -1;
      }
      for (let k = 0; k < 6; k++) {
        if (slotT[k] < 0) continue;
        slotT[k] += dt;
        const e = Math.min(1, slotT[k] / 0.35);
        slotAsh[k].scale.set(0.7 * e, 0.3 * e, 1.3 * e);
        if (e >= 1) slotT[k] = -1;
      }
    },
  };
}
