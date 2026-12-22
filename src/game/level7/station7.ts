import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Ctx } from '../ctx';
import { shadowed, SUNLIT, variant } from '../mats';
import type { Figure } from './figure7';
import { envScale, l7Image, useL7Tex } from './tex7';

/**
 * 第七关的位置：书斋西南角、西窗下（WORLD「书斋里有什么」）。方位照 WORLD：-Z 北、+X 西、+Z 南。
 * 铜人立在一张紫檀高座上（座面和第三关的条案一样高），座前一只朱漆盘；
 * 它东北边、日影落下的方向立一架黑漆屏风，屏上平脱银片的舞姿（银片用目标姿态在同一盏光下投影生成，诚实条件 10）。
 * 光是第六关交过来的那盏西窗斜阳（`ctx.l6.sun()`），本关调到申时。
 */
export const FLOOR = -9;
/** 高座面上、转座底面的中心 */
export const F = new THREE.Vector3(24, 0, 18);

// 申时的日：冬日西南偏西、很低。方位从北顺时针量
const SUN_AZ = THREE.MathUtils.degToRad(235);
const SUN_EL = THREE.MathUtils.degToRad(13);
/** 朝太阳的方向 */
export const SUN_DIR = new THREE.Vector3(-Math.sin(SUN_AZ) * Math.cos(SUN_EL), Math.sin(SUN_EL), -Math.cos(SUN_AZ) * Math.cos(SUN_EL));
/** 影子落下的水平方向（朝东北） */
export const SHADOW_H = new THREE.Vector3(-SUN_DIR.x, 0, -SUN_DIR.z).normalize();
/** 铜人面朝西窗时转座的角度（+Z 转到朝太阳） */
export const FACE_WINDOW = Math.atan2(SUN_DIR.x, SUN_DIR.z);
/** 光打在哪（铜人和屏之间偏铜人一点） */
const SUN_AIM = F.clone().add(new THREE.Vector3(0, 3.2, 0)).addScaledVector(SHADOW_H, 2.6);
const SUN_DIST = 44;
export const SUN_POS = SUN_AIM.clone().addScaledVector(SUN_DIR, SUN_DIST);
/** 日落时太阳往下落多少 */
const SUN_DROP = 7.9;

/** 屏：在铜人东北 6 单位、影子落下的那条线上 */
const SCREEN_D = 6.2;
/**
 * 屏面朝向：迎着光（方位 55°）往交互机位那边（方位约 20°）偏 15°。
 * 正对着光的话从机位看过去屏面斜 35°；偏一点以后光斜 15°（影子拉长不到 4%，银片是同一个投影生成的，照样对齐），屏面只斜 20° 左右
 */
const SCREEN_YAW = THREE.MathUtils.degToRad(40);
const SCREEN_N = new THREE.Vector3(Math.sin(SCREEN_YAW), 0, Math.cos(SCREEN_YAW));
export const SCREEN = {
  c: F.clone().addScaledVector(SHADOW_H, SCREEN_D).setY(2.7),
  w: 9.0,
  h: 9.8,
  n: SCREEN_N,
  /** 正对屏看时的「右」 */
  r: new THREE.Vector3(SCREEN_N.z, 0, -SCREEN_N.x),
};
/** 高座的朝向：正面对着交互机位（偏南） */
export const STAND_YAW = 0.12;

export interface Station7 {
  root: THREE.Group;
  /** 铜人装在这儿（高座面上） */
  seat: THREE.Group;
  /** 朱漆盘：五件脏器摆在盘里的位置（高座局部） */
  tray: THREE.Group;
  trayAt: Record<string, THREE.Vector3>;
  /** 朱漆盘升到腰前（1）、落回座面（0）：装脏器用近景，盘和槽口才同框 */
  liftTray(k: number): void;
  /** 四片银（头、左臂、右臂、扇）和一道身形的刻线 */
  silver: THREE.MeshStandardMaterial[];
  screen: THREE.Group;
  /** 局部补光 */
  fill: THREE.PointLight;
  rim: THREE.DirectionalLight;
  /** 目标姿态摆好以后从光那边投影，生成四片银 */
  bake(fig: Figure): void;
}

/** 窗：本关自己的窗格（第六关那张窗棂太密，横过铜人和屏会把影子切碎）。中间大开，四边一圈棂格 */
function windowCookie(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#fff';
  g.fillRect(18, 14, 220, 228);
  g.fillStyle = '#000';
  // 四边一圈窗格：两侧各两根竖棂，上下各一道横档
  for (const x of [30, 46, 206, 222]) g.fillRect(x - 3, 14, 6, 228);
  for (const y of [30, 226]) g.fillRect(18, y - 3, 220, 6);
  const blur = document.createElement('canvas');
  blur.width = blur.height = 256;
  const b = blur.getContext('2d')!;
  b.filter = 'blur(5px)';
  b.drawImage(c, 0, 0);
  const t = new THREE.CanvasTexture(blur);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * 接过第六关的斜阳，调到申时。k：0 申时（解谜时），1 日落（结局）。
 * 斜阳只有一盏（主 session 2026-12-09 定）：第六关建、本关开局接过去，从此归本关管。
 */
let cookie: THREE.Texture | null = null;
export function applySun(sun: { light: THREE.SpotLight; shaft: THREE.Object3D }, k: number): void {
  const { light, shaft } = sun;
  cookie ??= windowCookie();
  light.map = cookie;
  const parent = light.parent;
  const pos = SUN_POS.clone();
  // 日落：更低、更红。最后一道光平平地打在铜人的脸和伸出的手上，把它的影子长长地投到屏上
  // （G3 第二轮美术评审：终章没有任何「光的变化」；原来落日往下打在裙上，从终章机位看不见）
  pos.y -= SUN_DROP * k;
  const aim = SUN_AIM.clone();
  aim.y += 0.9 * k;
  if (parent) {
    parent.updateWorldMatrix(true, false);
    parent.worldToLocal(pos);
  }
  light.position.copy(pos);
  const tgt = aim.clone();
  if (light.target.parent) light.target.parent.worldToLocal(tgt);
  light.target.position.copy(tgt);
  light.angle = 0.2;
  light.penumbra = 0.35;
  light.decay = 0;
  light.distance = 0;
  light.color.setRGB(1, 0.68 - 0.32 * k, 0.4 - 0.28 * k);
  light.intensity = 6 * (1 - 0.25 * k);
  light.castShadow = true;
  light.shadow.camera.near = 20;
  light.shadow.camera.far = 80;
  light.shadow.bias = -0.0003;
  light.shadow.normalBias = 0.02;
  light.shadow.camera.updateProjectionMatrix();
  light.visible = true;
  // 光柱：照第六关的做法，从窗那头（粗、淡）落到铜人身上（细、亮）
  const from = SUN_POS.clone().setY(SUN_POS.y - SUN_DROP * k);
  const len = from.distanceTo(aim) * 0.85;
  const dir = from.clone().sub(aim).normalize();
  const sp = aim.clone().addScaledVector(dir, len / 2 + 3);
  if (shaft.parent) shaft.parent.worldToLocal(sp);
  shaft.position.copy(sp);
  shaft.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  shaft.scale.set(1.3, len, 1.3);
  shaft.visible = true;
  const m = (shaft.children[0] as THREE.Mesh | undefined)?.material as THREE.ShaderMaterial | undefined;
  if (m?.uniforms?.opacity) m.uniforms.opacity.value = 0.055 * (1 - 0.5 * k);
}

/** 紫檀：照第一关的紫檀（mats.wood） */
export function buildStation7(ctx: Ctx): Station7 {
  const { stage, mats } = ctx;
  const root = new THREE.Group();
  stage.scene.add(root);

  // 斜阳直照的木头：底色退掉一点红
  const sunWood = variant(mats.woodDark, { color: SUNLIT, clearcoat: 0.25 });
  const sunCarved = variant(mats.carved, { color: new THREE.Color(0.36, 0.31, 0.25), clearcoat: 0.2 });

  // ---- 高座：紫檀香几式，四腿内翻马蹄，面下一圈牙板 ----
  // 铜人站在高座靠后的地方，座前留出放朱漆盘的地方
  const stand = new THREE.Group();
  stand.position.copy(F).add(new THREE.Vector3(Math.sin(STAND_YAW), 0, Math.cos(STAND_YAW)).multiplyScalar(0.45));
  stand.rotation.y = STAND_YAW;
  root.add(stand);
  {
    const W = 4.6;
    const D = 3.8;
    // 紫檀：用深一档的木色（第一关的 wood 在斜阳下发橙红，像新漆的红木小桌）
    const wood = sunWood;
    // 座面另用一份：清漆、底层镜面都压低（第二轮之后：终章从窗这一侧看，座面斜着反出一片灰白；和漆屏同一个原因）
    const topWood = variant(sunWood, { clearcoat: 0.15, specularIntensity: 0.3 });
    const top = new THREE.Mesh(new RoundedBoxGeometry(W, 0.3, D, 3, 0.06), topWood);
    top.position.y = -0.15;
    stand.add(top);
    envScale(top, 0.35);
    // 面下束腰一圈，再一道托腮
    const edge = new THREE.Mesh(new RoundedBoxGeometry(W - 0.3, 0.2, D - 0.3, 2, 0.04), wood);
    edge.position.y = -0.4;
    stand.add(edge);
    const sill = new THREE.Mesh(new RoundedBoxGeometry(W - 0.1, 0.1, D - 0.1, 2, 0.04), wood);
    sill.position.y = -0.55;
    stand.add(edge);
    for (const [w, d, x, z] of [
      [W - 0.5, 0.06, 0, D / 2 - 0.18],
      [W - 0.5, 0.06, 0, -D / 2 + 0.18],
      [0.06, D - 0.5, W / 2 - 0.18, 0],
      [0.06, D - 0.5, -W / 2 + 0.18, 0],
    ] as const) {
      const apron = new THREE.Mesh(new RoundedBoxGeometry(w, 0.55, d, 2, 0.02), sunCarved);
      apron.position.set(x, -0.86, z);
      stand.add(apron);
    }
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const leg = new THREE.Mesh(new RoundedBoxGeometry(0.42, FLOOR * -1 - 0.5, 0.42, 2, 0.07), wood);
        leg.position.set(sx * (W / 2 - 0.22), (FLOOR + 0.0) / 2 - 0.25, sz * (D / 2 - 0.22));
        stand.add(leg);
        const hoof = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.36, 0.56, 2, 0.1), wood);
        hoof.position.set(sx * (W / 2 - 0.18), FLOOR + 0.16, sz * (D / 2 - 0.18));
        stand.add(hoof);
      }
    // 腿间一圈托泥
    for (const [w, d, x, z] of [
      [W - 0.3, 0.12, 0, D / 2 - 0.2],
      [W - 0.3, 0.12, 0, -D / 2 + 0.2],
      [0.12, D - 0.3, W / 2 - 0.2, 0],
      [0.12, D - 0.3, -W / 2 + 0.2, 0],
    ] as const) {
      const r = new THREE.Mesh(new RoundedBoxGeometry(w, 0.14, d, 2, 0.04), wood);
      r.position.set(x, FLOOR + 1.2, z);
      stand.add(r);
    }
  }
  shadowed(stand);
  // 铜人装在座面上（转座底面在 F）
  const seat = new THREE.Group();
  seat.position.copy(F);
  root.add(seat);

  // ---- 朱漆盘：座前，五件脏器一字排开 ----
  const tray = new THREE.Group();
  tray.position.set(0.1, 0, 1.38);
  stand.add(tray);
  const trayAt: Record<string, THREE.Vector3> = {};
  {
    // 朱漆：底层镜面压低（斜阳擦过盘壁时整圈发粉，第一轮美术评审说像塑料蛋糕盒）
    const lac = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.55, 0.12, 0.07), roughness: 0.45, specularIntensity: 0.3, clearcoat: 0.3, clearcoatRoughness: 0.35 });
    useL7Tex(lac, 'l7_tray', { repeat: [1, 0.5] });
    // 盘壁单独贴一份（原来是贴图到之前克隆的，一直是素色，斜阳下发橙）
    const lacIn = lac.clone();
    useL7Tex(lacIn, 'l7_tray', { repeat: [1, 0.12] });
    const bottom = new THREE.Mesh(new RoundedBoxGeometry(2.6, 0.06, 0.95, 2, 0.025), lac);
    bottom.position.y = 0.03;
    tray.add(bottom);
    const walls: THREE.BufferGeometry[] = [];
    for (const [w, d, x, z] of [
      [2.6, 0.06, 0, 0.445],
      [2.6, 0.06, 0, -0.445],
      [0.06, 0.95, 1.27, 0],
      [0.06, 0.95, -1.27, 0],
    ] as const) {
      walls.push(new RoundedBoxGeometry(w, 0.16, d, 2, 0.02).translate(x, 0.1, z));
    }
    tray.add(new THREE.Mesh(mergeGeometries(walls)!, lacIn));
    // 盘沿一圈金：四根细条压在盘壁顶上
    const lips: THREE.BufferGeometry[] = [];
    for (const [w, d, x, z] of [
      [2.64, 0.075, 0, 0.445],
      [2.64, 0.075, 0, -0.445],
      [0.075, 0.96, 1.27, 0],
      [0.075, 0.96, -1.27, 0],
    ] as const) {
      lips.push(new RoundedBoxGeometry(w, 0.02, d, 2, 0.008).translate(x, 0.185, z));
    }
    // 盘升到近景里，亮金的盘沿正好把斜阳照进镜头、糊成一片白：盘沿用哑一些的金
    const lipGold = mats.gold.clone();
    lipGold.roughness = 0.62;
    lipGold.color.multiplyScalar(0.55);
    tray.add(new THREE.Mesh(mergeGeometries(lips)!, lipGold));
    const order = ['肝', '心', '脾', '肺', '肾'];
    order.forEach((o, i) => (trayAt[o] = new THREE.Vector3(-0.96 + i * 0.48, 0.1, 0)));
    shadowed(tray);
    tray.traverse((m) => {
      const mesh = m as THREE.Mesh;
      if (mesh.isMesh) envScale(mesh, 0.3);
    });
  }

  // 托盘的两根铜杆：落着的时候缩在座里、不显；盘升起来，杆跟着从座面里抽出来
  const TRAY_UP = 3.12;
  const posts = new THREE.Mesh(
    mergeGeometries(
      [-0.8, 0.8].flatMap((x) => [new THREE.CylinderGeometry(0.045, 0.045, 1, 16).translate(x, 0.5, 0), new THREE.CylinderGeometry(0.028, 0.028, 1, 16).translate(x, 1.5, 0)]),
    )!,
    mats.bronze,
  );
  posts.position.copy(tray.position);
  posts.visible = false;
  posts.castShadow = posts.receiveShadow = true;
  stand.add(posts);
  const liftTray = (k: number) => {
    tray.position.y = TRAY_UP * k;
    posts.visible = k > 0.001;
    posts.scale.y = Math.max(0.001, (TRAY_UP * k) / 2);
  };

  // ---- 漆屏：黑漆座屏，屏心 AI 漆面（四边螺钿缠枝），中间平脱银片的舞姿 ----
  const screen = new THREE.Group();
  {
    const m = new THREE.Matrix4().makeBasis(SCREEN.r, new THREE.Vector3(0, 1, 0), SCREEN.n);
    screen.quaternion.setFromRotationMatrix(m);
    screen.position.copy(SCREEN.c);
    root.add(screen);
    // 漆光要有，可是不能有一块正对着斜阳的炫光（G3 第一张截图：高光正落在举扇那两片银上，整块白掉）
    // 黑漆：漆底压到很暗，底层的镜面反射也压下去，罩一层薄清漆，斜阳在屏角上擦出一块亮（「漆面冷亮」）。
    // G3 美术评审：漆色 1.0 时斜阳下整片发成米黄像纸屏；压到 0.32 还是一大块卡其灰，抢了铜人——
    // 量下来那片灰主要是底层 F0 0.04 的镜面在低角度斜阳下的反光，不是漆色。现在亮处约 20–50、影子约 1，影子照样分得开
    const lac = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.11, 0.075, 0.06), roughness: 0.5, specularIntensity: 0.2, clearcoat: 0.2, clearcoatRoughness: 0.32 });
    useL7Tex(lac, 'l7_screen', { wrap: THREE.ClampToEdgeWrapping });
    void l7Image('l7_screen').then((im) => {
      if (im) lac.color.setRGB(0.2, 0.18, 0.16);
    });
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN.w, SCREEN.h), lac);
    panel.receiveShadow = true;
    screen.add(panel);
    envScale(panel, 0.3);
    const back = new THREE.Mesh(new THREE.BoxGeometry(SCREEN.w, SCREEN.h, 0.12), new THREE.MeshStandardMaterial({ color: 0x0b0706, roughness: 0.6 }));
    back.position.z = -0.07;
    screen.add(back);
    // 紫檀屏框、站牙、底座
    const fr = 0.34;
    for (const [w, h, x, y] of [
      [SCREEN.w + fr * 2, fr, 0, SCREEN.h / 2 + fr / 2],
      [SCREEN.w + fr * 2, fr, 0, -SCREEN.h / 2 - fr / 2],
      [fr, SCREEN.h, SCREEN.w / 2 + fr / 2, 0],
      [fr, SCREEN.h, -SCREEN.w / 2 - fr / 2, 0],
    ] as const) {
      const b = new THREE.Mesh(new RoundedBoxGeometry(w, h, 0.36, 2, 0.06), sunWood);
      b.position.set(x, y, -0.04);
      screen.add(b);
    }
    const baseY = FLOOR - SCREEN.c.y;
    const bottomY = -SCREEN.h / 2 - fr;
    // 屏下一段绦环板，落到地上的两只抱鼓墩
    const skirt = new THREE.Mesh(new RoundedBoxGeometry(SCREEN.w + fr * 2, bottomY - baseY - 1.0, 0.3, 2, 0.05), sunCarved);
    skirt.position.set(0, (bottomY + baseY + 1.0) / 2, -0.04);
    screen.add(skirt);
    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(new RoundedBoxGeometry(fr, bottomY - baseY, 0.4, 2, 0.06), sunWood);
      post.position.set(sx * (SCREEN.w / 2 + fr / 2), (bottomY + baseY) / 2, -0.04);
      screen.add(post);
      const foot = new THREE.Mesh(new RoundedBoxGeometry(0.7, 0.7, 2.4, 3, 0.25), sunWood);
      foot.position.set(sx * (SCREEN.w / 2 + fr / 2), baseY + 0.35, -0.04);
      screen.add(foot);
      // 站牙：前后各一块
      for (const sz of [-1, 1]) {
        const ya = new THREE.Mesh(new RoundedBoxGeometry(0.16, 1.4, 0.7, 2, 0.05), sunCarved);
        ya.position.set(sx * (SCREEN.w / 2 + fr / 2), baseY + 1.3, -0.04 + sz * 0.6);
        ya.rotation.x = sz * 0.35;
        screen.add(ya);
      }
    }
    shadowed(screen);
    panel.castShadow = false;
  }

  // ---- 银片：四片 + 一道身形刻线（bake 时生成） ----
  const silver: THREE.MeshStandardMaterial[] = [];
  const silverMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i++) {
    const outline = i === 4;
    // 银：纯金属、反射率压低（G3 美术评审说像粉笔白：斜阳直射下 0x6e7378 的银一照就到 200 以上、整片发白）。
    // 0x34373c 下斜阳里约 90–170，錾纹看得出，比漆面亮一大截，又不抢「亮了」的金边
    // 身形刻线压到一道暗线（G4 第 4 条：原来 0x4a4c50 一圈浅色描边，整个影子像描了边）
    const mat = new THREE.MeshStandardMaterial({
      color: outline ? 0x26272a : 0x34373c,
      metalness: outline ? 0.4 : 1,
      roughness: outline ? 0.7 : 0.3,
      emissive: 0xffb45a,
      emissiveIntensity: 0,
      alphaTest: 0.5,
      polygonOffset: true,
      polygonOffsetFactor: -2 - i,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN.w, SCREEN.h), mat);
    mesh.position.z = 0.004 + i * 0.001;
    mesh.receiveShadow = true;
    mesh.visible = false;
    screen.add(mesh);
    envScale(mesh, outline ? 0.2 : 1.3);
    // 平脱银片上錾着细纹（借铜甲的錾花当凹凸）
    // 錾纹浅一些、粗一些（第二轮美术评审：5×5、0.8 时看着像砂浆颗粒）
    if (!outline) useL7Tex(mat, 'l7_bronze', { bumpOnly: true, bump: 0.35, repeat: [2.5, 2.5] });
    silver.push(mat);
    silverMeshes.push(mesh);
  }

  // ---- 局部补光：机位那一侧一盏很弱的暖光（胸前、脸读得出来），身后一道冷边 ----
  const fill = new THREE.PointLight(0xffc896, 0, 16, 2);
  fill.position.copy(F).add(new THREE.Vector3(1.5, 6.5, 7));
  root.add(fill);
  const rim = new THREE.DirectionalLight(0x9fb4d8, 0);
  rim.position.copy(F).add(new THREE.Vector3(-8, 10, -12));
  rim.target.position.copy(F).add(new THREE.Vector3(0, 3, 0));
  root.add(rim, rim.target);

  // =====================================================================
  //  银片：目标姿态从光源那边投影到屏面上（和真影子同一个投影），每个部位一片
  // =====================================================================
  const bake = (fig: Figure) => {
    const r = stage.renderer;
    // 遮罩 2048 见方、视角只比屏宽一点：屏面上约 1000 像素，银片边缘才不锯齿（第一版 1024 × 2.3 倍视角，屏上只有四百来像素）
    const S = 2048;
    const rt = new THREE.WebGLRenderTarget(S, S);
    const cam = new THREE.PerspectiveCamera(20, 1, 1, 200);
    cam.position.copy(SUN_POS);
    cam.lookAt(SCREEN.c);
    // 视角罩住整面屏
    let maxA = 0;
    const fwd = SCREEN.c.clone().sub(SUN_POS).normalize();
    for (const sx of [-1, 1])
      for (const sy of [-1, 1]) {
        const p = SCREEN.c.clone().addScaledVector(SCREEN.r, (sx * SCREEN.w) / 2).add(new THREE.Vector3(0, (sy * SCREEN.h) / 2, 0));
        maxA = Math.max(maxA, p.sub(SUN_POS).normalize().angleTo(fwd));
      }
    cam.fov = THREE.MathUtils.radToDeg(maxA * 2.08);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    cam.layers.set(7);
    const scene = stage.scene;
    const bg = scene.background;
    const ov = scene.overrideMaterial;
    const fog = scene.fog;
    scene.background = null;
    scene.fog = null;
    scene.overrideMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const prevRT = r.getRenderTarget();
    const prevClear = r.getClearColor(new THREE.Color());
    const prevAlpha = r.getClearAlpha();
    fig.root.updateMatrixWorld(true);
    const keys = ['head', 'LA', 'RA', 'fan', 'body'] as const;
    const masks: Uint8Array[] = [];
    const px = new Uint8Array(S * S * 4);
    for (const k of keys) {
      for (const m of fig.parts[k]) m.layers.enable(7);
      r.setRenderTarget(rt);
      r.setClearColor(0x000000, 1);
      r.clear();
      r.render(scene, cam);
      r.readRenderTargetPixels(rt, 0, 0, S, S, px);
      const bit = new Uint8Array(S * S);
      for (let q = 0; q < S * S; q++) bit[q] = px[q * 4] > 127 ? 1 : 0;
      masks.push(bit);
      for (const m of fig.parts[k]) m.layers.disable(7);
    }
    r.setRenderTarget(prevRT);
    r.setClearColor(prevClear, prevAlpha);
    scene.background = bg;
    scene.overrideMaterial = ov;
    scene.fog = fog;
    rt.dispose();

    // 屏面上逐点取：这一点往光那边看，被哪个部位挡着
    const W = 960;
    const H = Math.round((W * SCREEN.h) / SCREEN.w);
    const own = new Int8Array(W * H).fill(-1);
    const body = new Uint8Array(W * H);
    const p = new THREE.Vector3();
    // 优先级：扇 > 右臂 > 头 > 左臂（重叠处归前面的）
    const prio = [3, 2, 0, 1];
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        const u = (i + 0.5) / W - 0.5;
        const v = 0.5 - (j + 0.5) / H;
        p.copy(SCREEN.c).addScaledVector(SCREEN.r, u * SCREEN.w);
        p.y += v * SCREEN.h;
        p.project(cam);
        const x = Math.floor(((p.x + 1) / 2) * S);
        const y = Math.floor(((p.y + 1) / 2) * S);
        if (x < 0 || y < 0 || x >= S || y >= S) continue;
        const at = y * S + x;
        for (const k of prio)
          if (masks[k][at]) {
            own[j * W + i] = k;
            break;
          }
        if (masks[4][at]) body[j * W + i] = 1;
      }
    // 片与片之间留一道细缝（平脱是一片一片嵌的）；身形只留外轮廓一道刻线
    const canv = keys.map(() => {
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      return c;
    });
    const imgs = canv.map((c) => c.getContext('2d')!.createImageData(W, H));
    const near = (i: number, j: number, k: number, rr: number) => {
      for (let dj = -rr; dj <= rr; dj++)
        for (let di = -rr; di <= rr; di++) {
          const ii = i + di;
          const jj = j + dj;
          if (ii < 0 || jj < 0 || ii >= W || jj >= H) continue;
          const o = own[jj * W + ii];
          if (o >= 0 && o !== k) return true;
        }
      return false;
    };
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        const idx = j * W + i;
        const k = own[idx];
        if (k >= 0 && !near(i, j, k, 2)) {
          const d = imgs[k].data;
          d[idx * 4] = d[idx * 4 + 1] = d[idx * 4 + 2] = d[idx * 4 + 3] = 255;
        }
        if (body[idx] && k < 0) {
          let edge = false;
          for (const [di, dj] of [
            [3, 0],
            [-3, 0],
            [0, 3],
            [0, -3],
          ]) {
            const ii = i + di;
            const jj = j + dj;
            if (ii < 0 || jj < 0 || ii >= W || jj >= H || (!body[jj * W + ii] && own[jj * W + ii] < 0)) edge = true;
          }
          if (edge) {
            const d = imgs[4].data;
            d[idx * 4] = d[idx * 4 + 1] = d[idx * 4 + 2] = d[idx * 4 + 3] = 255;
          }
        }
      }
    canv.forEach((c, k) => {
      c.getContext('2d')!.putImageData(imgs[k], 0, 0);
      // 边缘柔一点（alphaTest 0.5 下就是抗锯齿后的边）
      const s = document.createElement('canvas');
      s.width = W;
      s.height = H;
      const g = s.getContext('2d')!;
      g.filter = 'blur(1.2px)';
      g.drawImage(c, 0, 0);
      const t = new THREE.CanvasTexture(s);
      t.colorSpace = THREE.NoColorSpace;
      t.anisotropy = 8;
      silver[k].alphaMap = t;
      // 亮起来是贴边一道细金线、片上微微泛暖，不是整片平涂的橙，也不要外发光（G3 两轮美术评审）：原形减去模糊过的自己＝贴边的一圈
      if (k < 4) {
        const e = document.createElement('canvas');
        e.width = W;
        e.height = H;
        const eg = e.getContext('2d')!;
        eg.fillStyle = '#000';
        eg.fillRect(0, 0, W, H);
        eg.filter = 'blur(3px)';
        eg.drawImage(c, 0, 0);
        const soft = eg.getImageData(0, 0, W, H).data;
        const hard = imgs[k].data;
        const out = eg.createImageData(W, H);
        for (let q = 0; q < W * H; q++) {
          const a = hard[q * 4] / 255;
          const v = Math.min(1, Math.max(0, (a - soft[q * 4] / 255) * 3.2) + 0.1 * a);
          out.data[q * 4] = out.data[q * 4 + 1] = out.data[q * 4 + 2] = Math.round(v * 255);
          out.data[q * 4 + 3] = 255;
        }
        eg.filter = 'none';
        eg.putImageData(out, 0, 0);
        const et = new THREE.CanvasTexture(e);
        et.colorSpace = THREE.SRGBColorSpace;
        silver[k].emissiveMap = et;
      }
      silver[k].needsUpdate = true;
      silverMeshes[k].visible = true;
    });
  };

  return { root, seat, tray, trayAt, liftTray, silver, screen, fill, rim, bake };
}
